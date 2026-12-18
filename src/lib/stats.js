// Numbers for charts, summaries, streaks and the "how today is going" notes.
import { activeOn, dayGet, dayValue, findTracker, foodTotals, hasData, normName, fmtNum } from './model.js'
import { addDays, lastDays, daysBetween } from './dates.js'
import { targetsForDay } from './targets.js'
import { rankFoods } from './foods.js'

export const MACRO_METRICS = {
  protein: { label: 'Protein', unit: 'g', color: 'methi' },
  kcal: { label: 'Calories', unit: 'kcal', color: 'haldi' },
  carbs: { label: 'Carbs', unit: 'g', color: 'steel' },
  fat: { label: 'Fat', unit: 'g', color: 'toor' },
  fibre: { label: 'Fibre', unit: 'g', color: 'leaf' }
}
const MACRO_ALIASES = { calories: 'kcal', calorie: 'kcal', energy: 'kcal', carb: 'carbs', carbohydrate: 'carbs', fiber: 'fibre', fats: 'fat', food: 'kcal' }

/** What a metric name refers to: a macro or a tracker. */
export function resolveMetric(doc, name) {
  const n = normName(name)
  const m = MACRO_METRICS[n] ? n : MACRO_ALIASES[n] || (MACRO_METRICS[n + 's'] ? n + 's' : null)
  if (m) return { kind: 'macro', key: m, ...MACRO_METRICS[m] }
  const t = findTracker(doc, name)
  if (t && t.kind === 'food') return { kind: 'macro', key: 'kcal', ...MACRO_METRICS.kcal }
  if (t) return { kind: 'tracker', tracker: t, label: t.name, unit: t.kind === 'sleep' ? 'h' : t.unit, color: t.color }
  return null
}

/** One value per day: [{date, value, target, parts}] oldest first. Missing days have value null. */
export function series(doc, metric, days, end) {
  const m = typeof metric === 'string' ? resolveMetric(doc, metric) : metric
  if (!m) return []
  return lastDays(end, days).map(date => {
    const day = dayGet(doc, date)
    if (m.kind === 'macro') {
      const has = day && day.food.length > 0
      return { date, value: has ? foodTotals(day)[m.key] : null, target: targetsForDay(doc, date)[m.key], state: day?.state || 'open' }
    }
    const t = m.tracker
    const parts = {}
    for (const v of t.variants || []) parts[v.id] = dayValue(doc, t, date, v.id)
    return { date, value: dayValue(doc, t, date), target: t.goal, parts, active: activeOn(t, date), state: day?.state || 'open' }
  })
}

export function avg(arr) {
  const xs = arr.filter(x => x != null && Number.isFinite(x))
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null
}

/** 7-day trailing average of a series (for weight). */
export function rolling(points, n = 7) {
  return points.map((p, i) => {
    const win = points.slice(Math.max(0, i - n + 1), i + 1).map(x => x.value)
    return { date: p.date, value: avg(win) }
  })
}

/** Score 0..100 for a day's food: protein reached and calories near target. */
export function dayScore(doc, date) {
  const day = dayGet(doc, date)
  if (!day || !day.food.length) return null
  const t = foodTotals(day), tg = targetsForDay(doc, date)
  const p = Math.min(1, t.protein / tg.protein)
  const k = Math.max(0, 1 - Math.abs(t.kcal - tg.kcal) / tg.kcal)
  return Math.round((p * 0.6 + k * 0.4) * 100)
}

export function streaks(doc, end) {
  const logged = d => { const day = dayGet(doc, d); return !!day && (hasData(day) || day.state === 'closed') }
  const proteinHit = d => { const day = dayGet(doc, d); return !!day && day.food.length > 0 && foodTotals(day).protein >= targetsForDay(doc, d).protein * 0.9 }
  const run = (fn, startAt) => { let n = 0, d = startAt; while (fn(d) && n < 3650) { n++; d = addDays(d, -1) } return n }
  // today still in progress: a streak that ended yesterday still counts
  const from = fn => (fn(end) ? end : addDays(end, -1))
  const best = (fn, days = 365) => {
    let b = 0, cur = 0
    for (const d of lastDays(end, days)) { cur = fn(d) ? cur + 1 : 0; b = Math.max(b, cur) }
    return b
  }
  return {
    logging: run(logged, from(logged)),
    protein: run(proteinHit, from(proteinHit)),
    bestLogging: best(logged),
    bestProtein: best(proteinHit)
  }
}

/** A summary of the last `days` days (cards in chat, Trends). */
export function summary(doc, days, end) {
  const dates = lastDays(end, days)
  const foodDays = dates.filter(d => (dayGet(doc, d)?.food.length || 0) > 0)
  const totals = foodDays.map(d => ({ d, ...foodTotals(dayGet(doc, d)), tg: targetsForDay(doc, d) }))
  const out = {
    days, end, start: dates[0],
    loggedDays: dates.filter(d => hasData(dayGet(doc, d))).length,
    notLogged: dates.filter(d => dayGet(doc, d)?.state === 'not_logged').length,
    closed: dates.filter(d => dayGet(doc, d)?.state === 'closed').length,
    avgKcal: avg(totals.map(t => t.kcal)),
    avgProtein: avg(totals.map(t => t.protein)),
    avgProteinTarget: avg(totals.map(t => t.tg.protein)),
    avgKcalTarget: avg(totals.map(t => t.tg.kcal)),
    proteinHitDays: totals.filter(t => t.protein >= t.tg.protein * 0.9).length,
    foodDays: foodDays.length,
    trackers: []
  }
  for (const t of doc.trackers) {
    if (t.kind === 'food') continue
    const vals = dates.map(d => dayValue(doc, t, d))
    const has = vals.filter(v => v != null)
    if (!has.length) continue
    const row = { id: t.id, name: t.name, kind: t.kind, unit: t.unit, color: t.color, days: has.length, avg: avg(has), total: has.reduce((s, x) => s + x, 0) }
    if (t.kind === 'workout') {
      const st = dates.map(d => (dayGet(doc, d)?.entries || []).filter(e => e.t === t.id).pop()?.status).filter(Boolean)
      row.done = st.filter(s => s === 'done').length; row.partial = st.filter(s => s === 'partial').length; row.skipped = st.filter(s => s === 'skipped').length
    }
    if (t.agg === 'last') { row.first = has[0]; row.last = has[has.length - 1]; row.change = row.last - row.first }
    out.trackers.push(row)
  }
  const scored = foodDays.map(d => ({ date: d, score: dayScore(doc, d) })).sort((a, b) => b.score - a.score)
  out.best = scored[0] || null
  out.worst = scored.length > 1 ? scored[scored.length - 1] : null
  out.lines = summaryLines(out)
  return out
}

function summaryLines(s) {
  const lines = []
  if (!s.loggedDays) return [`Nothing logged in the last ${s.days} days.`]
  lines.push(`Logged ${s.loggedDays} of ${s.days} days${s.notLogged ? ` (${s.notLogged} marked not logged)` : ''}.`)
  if (s.avgProtein != null) lines.push(`Protein ${Math.round(s.avgProtein)} g a day on average (target ${Math.round(s.avgProteinTarget)} g); hit on ${s.proteinHitDays} of ${s.foodDays} food days.`)
  if (s.avgKcal != null) lines.push(`Calories ${Math.round(s.avgKcal)} kcal a day on average (target ${Math.round(s.avgKcalTarget)}).`)
  for (const t of s.trackers) {
    if (t.kind === 'workout') lines.push(`Workouts: ${t.done} done${t.partial ? `, ${t.partial} partial` : ''}${t.skipped ? `, ${t.skipped} skipped` : ''}.`)
    else if (t.change != null && t.days > 1) lines.push(`${t.name} ${fmtNum(t.last)} ${t.unit} (${t.change > 0 ? '+' : ''}${fmtNum(t.change)} ${t.unit}).`)
    else if (t.kind === 'sleep') lines.push(`Sleep ${fmtNum(t.avg)} h a night on average.`)
    else if (t.kind === 'check') lines.push(`${t.name} on ${t.days} days.`)
    else lines.push(`${t.name}: ${fmtNum(t.avg, t.avg >= 100 ? 0 : 1)}${t.unit ? ' ' + t.unit : ''} a day on average over ${t.days} days.`)
  }
  return lines
}

/** Short notes for the Today screen. tone: good | info | warn */
export function todayNotes(doc, date, today) {
  const notes = []
  const day = dayGet(doc, date)
  const tg = targetsForDay(doc, date)
  if (day?.state === 'not_logged') return [{ tone: 'info', text: 'Marked as not logged. Nothing here counts towards your averages.' }]
  if (!day || !hasData(day)) {
    return [{ tone: 'info', text: date === today ? 'Nothing logged yet. Type “tea”, “2 rotis and dal”, or scan a label.' : 'Nothing logged on this day.' }]
  }
  const t = foodTotals(day)
  if (day.food.length) {
    const left = Math.round(tg.protein - t.protein)
    if (left <= 0) notes.push({ tone: 'good', text: `Protein target reached: ${Math.round(t.protein)} g of ${tg.protein} g.` })
    else {
      const rich = rankFoods(doc).filter(f => (f.protein || 0) >= 10).sort((a, b) => b.protein / (b.kcal || 1) - a.protein / (a.kcal || 1))[0]
      notes.push({ tone: left > tg.protein * 0.5 ? 'warn' : 'info', text: `${left} g protein to go${rich ? ` — ${rich.name} adds ${Math.round(rich.protein)} g` : ''}.` })
    }
    const kLeft = Math.round(tg.kcal - t.kcal)
    if (kLeft < -tg.kcal * 0.08) notes.push({ tone: 'warn', text: `${-kLeft} kcal over today's ${tg.kcal} kcal.` })
    else if (kLeft >= 0) notes.push({ tone: 'info', text: `${kLeft} kcal left of ${tg.kcal}${tg.training ? ' (training day)' : ''}.` })
    else notes.push({ tone: 'good', text: `Calories right on target.` })
    const est = day.food.filter(f => f.estimate).length
    if (est) notes.push({ tone: 'warn', text: `${est} food${est > 1 ? 's are' : ' is'} an estimate — tap to fix.` })
  }
  for (const tr of doc.trackers) {
    if (!activeOn(tr, date) || tr.kind === 'food') continue
    const v = dayValue(doc, tr, date)
    if (tr.goalDir === 'max' && tr.goal && v != null) {
      if (v > tr.goal) notes.push({ tone: 'warn', text: `${tr.name} ${fmtNum(v)} ${tr.unit} — over your ${tr.goal} ${tr.unit} limit.` })
      else if (v >= tr.goal * 0.75) notes.push({ tone: 'info', text: `${tr.name} ${fmtNum(v)} of ${tr.goal} ${tr.unit}; keep the rest light.` })
    } else if (tr.goalDir === 'max' && !tr.goal && tr.kind === 'count') {
      const prev = lastDays(addDays(date, -1), 14).map(d => dayValue(doc, tr, d)).filter(x => x != null)
      const a = avg(prev)
      if (v != null && a != null && prev.length >= 3) {
        const diff = Math.round((v - a) * 10) / 10
        notes.push({ tone: diff <= 0 ? 'good' : 'warn', text: `${tr.name}: ${v} today vs ${fmtNum(a)} a day over the last two weeks.` })
      }
    } else if (tr.goal && tr.goalDir === 'min' && tr.kind === 'amount' && date === today) {
      const left = tr.goal - (v || 0)
      if (left > 0 && v != null) notes.push({ tone: 'info', text: `${tr.name}: ${fmtNum(left, 0)} ${tr.unit} to go.` })
    }
  }
  if (day.state === 'closed') notes.push({ tone: 'good', text: 'Day closed.' })
  return notes.slice(0, 5)
}

/** Day states for a month heat-map: [{date, state:'closed'|'not_logged'|'logged'|'empty'|'future', score}] */
export function monthCells(doc, monthIso, today) {
  const [y, m] = monthIso.split('-').map(Number)
  const first = `${y}-${String(m).padStart(2, '0')}-01`
  const cells = []
  let d = first
  while (Number(d.slice(5, 7)) === m) {
    const day = dayGet(doc, d)
    let state = 'empty'
    if (daysBetween(today, d) > 0) state = 'future'
    else if (day?.state === 'not_logged') state = 'not_logged'
    else if (day?.state === 'closed') state = 'closed'
    else if (hasData(day)) state = 'logged'
    cells.push({ date: d, state, score: dayScore(doc, d) })
    d = addDays(d, 1)
  }
  return cells
}
