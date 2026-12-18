// What each tool does to the document. Handlers work on a copy; applyActions returns the new
// document plus one result per action, so the chat can preview a change (dry run), apply it, and
// undo it by keeping the document from before.
import {
  TEMPLATES, activeOn, clone, dayEnsure, dayGet, dayValue, findTracker, makeTracker, normName, startTracker,
  stopTracker, uid, fmtNum, trackerFromTemplate
} from './model.js'
import { addDays, hhmm, sleepHours, shortDate, timeKey } from './dates.js'
import { coreName, guessSlot, learnFood, rememberFood, resolveFood, findMemory, MACROS } from './foods.js'
import { TOOLS, READ_ONLY } from './tools-def.js'
import { resolveMetric } from './stats.js'
import { describe } from './oss-ai-core.js'

const r1 = v => Math.round(v * 10) / 10
const dayWord = (date, ctx) => (date === ctx.today ? 'today' : date === addDays(ctx.today, -1) ? 'yesterday' : `on ${shortDate(date)}`)

class ActionError extends Error {}
const fail = msg => { throw new ActionError(msg) }

/** Tracker for a name; built-in templates are switched on automatically from that date. */
function trackerFor(doc, name, date) {
  let t = findTracker(doc, name)
  if (t) return { t, started: false }
  const key = Object.keys(TEMPLATES).find(k => normName(k) === normName(name) || (TEMPLATES[k].aliases || []).some(a => normName(a) === normName(name)))
  if (!key || key === 'food') fail(`There is no “${name}” tracker yet. Say “start tracking ${name}” first.`)
  t = trackerFromTemplate(key, date)
  doc.trackers.push(t)
  return { t, started: true }
}

function ensureActive(t, date) {
  // logging on a day before the tracker started opens it from that day; later periods stay as they are
  if (!activeOn(t, date)) {
    const first = t.periods[0]
    if (date < first.start) first.start = date
    else t.periods.push({ start: date, end: date })
    t.periods.sort((a, b) => (a.start < b.start ? -1 : 1))
  }
}

function sortEntries(day, startHour) {
  day.entries.sort((a, b) => timeKey(a.at, startHour) - timeKey(b.at, startHour))
  day.food.sort((a, b) => timeKey(a.at, startHour) - timeKey(b.at, startHour))
}

function defaultTime(date, ctx, t) { return t || (date === ctx.today ? hhmm(ctx.now) : null) }

/** Did the user type these numbers themselves? Then they win over memory and the database. */
function typedByUser(item, text) {
  if (!text) return false
  const nums = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number)
  return ['kcal', 'protein'].some(k => Number.isFinite(item[k]) && nums.includes(item[k]))
}

function variantOf(t, v) {
  if (!v) return null
  const n = normName(v)
  return (t.variants || []).find(x => normName(x.name) === n || normName(x.id) === n) || null
}

const H = {
  log_food(doc, a, ctx) {
    const date = a.date || ctx.today
    const items = (a.items || []).filter(i => i && typeof i === 'object' && i.name)
    if (!items.length) fail('No food names to log.')
    const day = dayEnsure(doc, date)
    const at = defaultTime(date, ctx, a.time)
    const hour = at ? Number(at.split(':')[0]) : ctx.now.getHours()
    const caffeine = findTracker(doc, 'caffeine')
    const logged = []
    for (const it of items) {
      const qty = Number.isFinite(Number(it.qty)) && Number(it.qty) > 0 ? Number(it.qty) : 1
      const item = { ...it, qty }
      for (const m of MACROS) if (item[m] != null) item[m] = Number(item[m])
      const f = resolveFood(doc, item, { trustGiven: typedByUser(item, ctx.userText) || ctx.trustGiven })
      f.at = at
      f.slot = a.slot || it.slot || guessSlot(hour, findMemory(doc, f.name))
      f.via = ctx.via || 'chat'
      const caf = f.caffeineMg || 0
      delete f.caffeineMg
      day.food.push(f)
      learnFood(doc, f, date)
      if (caf && caffeine && activeOn(caffeine, date)) {
        day.entries.push({ id: uid(), t: caffeine.id, at, amount: caf, variant: f.name, link: f.id })
      }
      logged.push(f)
    }
    sortEntries(day, ctx.startHour)
    const kcal = logged.reduce((s, f) => s + (f.kcal || 0), 0), p = logged.reduce((s, f) => s + (f.protein || 0), 0)
    const est = logged.filter(f => f.estimate).map(f => f.name)
    return {
      summary: `Logged ${logged.map(f => (f.qty !== 1 ? `${fmtNum(f.qty)} × ` : '') + f.name).join(', ')} ${dayWord(date, ctx)} · ${Math.round(kcal)} kcal, ${r1(p)} g protein`,
      detail: `${dayWord(date, ctx)[0].toUpperCase() + dayWord(date, ctx).slice(1)} · ${Math.round(kcal)} kcal · ${r1(p)} g protein`,
      items: logged.map(f => ({ name: f.name, qty: f.qty, kcal: f.kcal, protein: f.protein, estimate: f.estimate, source: f.source })),
      warn: est.length ? `${est.join(', ')}: nutrition is an estimate — tap it on Today to fix.` : null,
      date
    }
  },

  log_tracker(doc, a, ctx) {
    const date = a.date || ctx.today
    const { t, started } = trackerFor(doc, a.tracker, date)
    if (['food', 'sleep', 'workout'].includes(t.kind)) fail(`Use ${t.kind === 'food' ? 'log_food' : 'log_' + t.kind} for ${t.name}.`)
    ensureActive(t, date)
    const day = dayEnsure(doc, date)
    const at = defaultTime(date, ctx, a.time)
    const e = { id: uid(), t: t.id, at }
    let what
    if (t.kind === 'check') {
      const item = a.variant || a.note || (t.items.length ? null : t.name)
      if (t.items.length && !item) fail(`Which ${t.name.toLowerCase()}? (${t.items.join(', ')})`)
      const known = t.items.find(i => normName(i) === normName(item))
      const name = known || item
      if (t.items.length && !known) t.items.push(name)
      if (day.entries.some(x => x.t === t.id && (x.item || null) === (t.items.length ? name : null))) {
        return { summary: `${name} already ticked ${dayWord(date, ctx)}`, date }
      }
      if (t.items.length) e.item = name; else e.amount = 1
      what = t.items.length ? `Ticked ${name}` : `Ticked ${t.name}`
    } else if (t.kind === 'note') {
      if (!a.note) fail(`What should the ${t.name} note say?`)
      e.note = a.note
      what = `Noted in ${t.name}: “${a.note}”`
    } else {
      let amount = a.amount
      const preset = a.variant && (t.presets || []).find(p => normName(p.name) === normName(a.variant))
      if (amount == null && preset) amount = preset.amount
      if (amount == null) amount = t.kind === 'count' ? 1 : t.step || 1
      e.amount = amount
      if (t.variants.length) {
        let v = variantOf(t, a.variant)
        if (!v && a.variant) { v = { id: normName(a.variant).replace(/ /g, '-'), name: a.variant.trim() }; t.variants.push(v) }
        e.variant = (v || t.variants[0]).id
      } else if (preset) e.variant = preset.name
      if (a.note) e.note = a.note
      const vName = t.variants.length ? (variantOf(t, e.variant)?.name || '').toLowerCase() : ''
      what = `Added ${fmtNum(amount)}${t.unit ? ' ' + t.unit : ''}${vName ? ' ' + vName : ''} to ${t.name}`
      if (t.agg === 'last') { day.entries = day.entries.filter(x => x.t !== t.id); what = `${t.name} ${fmtNum(amount)} ${t.unit}` }
    }
    day.entries.push(e)
    sortEntries(day, ctx.startHour)
    const total = dayValue(doc, t, date)
    const detail = ['count', 'amount', 'duration'].includes(t.kind) && t.agg !== 'last'
      ? `${dayWord(date, ctx)[0].toUpperCase() + dayWord(date, ctx).slice(1)}: ${fmtNum(total)}${t.unit ? ' ' + t.unit : ''} in total${t.goal ? ` (${t.goalDir === 'max' ? 'limit' : 'goal'} ${fmtNum(t.goal)})` : ''}${started ? ' · new tracker' : ''}`
      : `${dayWord(date, ctx)[0].toUpperCase() + dayWord(date, ctx).slice(1)}${started ? ' · new tracker' : ''}`
    return { summary: `${started ? `Started tracking ${t.name}. ` : ''}${what} ${dayWord(date, ctx)}`, detail, date }
  },

  start_tracker(doc, a, ctx) {
    const from = a.from || ctx.today
    const before = findTracker(doc, a.name)
    const wasRunning = before && before.periods[before.periods.length - 1].end === null
    const t = startTracker(doc, { name: a.name, kind: a.kind || 'count', unit: a.unit, goal: a.goal, variants: (a.variants || []).map(String) }, from)
    if (wasRunning) return { summary: `${t.name} is already being tracked (since ${shortDate(t.periods[t.periods.length - 1].start)})`, date: from }
    return { summary: `Tracking ${t.name} from ${from === ctx.today ? 'today' : shortDate(from)}${before ? ' again' : ''}. Earlier days are unchanged.`, date: from }
  },

  stop_tracker(doc, a, ctx) {
    const from = a.from || ctx.today
    const t = findTracker(doc, a.name)
    if (!t) fail(`There is no “${a.name}” tracker.`)
    if (t.kind === 'food') fail('Food is always tracked.')
    stopTracker(doc, a.name, from)
    const end = t.periods[t.periods.length - 1].end
    return { summary: `Stopped ${t.name}${end ? ` after ${shortDate(end)}` : ''}. Its history and charts are kept.`, date: from }
  },

  edit_entry(doc, a, ctx) {
    const date = a.date || ctx.today
    const day = dayGet(doc, date)
    if (!day) fail(`Nothing logged ${dayWord(date, ctx)}.`)
    const t = findTracker(doc, a.target)
    if (t && t.kind !== 'food') {
      const e = day.entries.filter(x => x.t === t.id).pop()
      if (!e) fail(`No ${t.name} entry ${dayWord(date, ctx)}.`)
      if (a.amount != null) e.amount = a.amount
      if (a.note != null) e.note = a.note
      if (a.time) e.at = a.time
      sortEntries(day, ctx.startHour)
      return { summary: `Changed ${t.name} ${dayWord(date, ctx)}${a.amount != null ? ` to ${fmtNum(a.amount)}${t.unit ? ' ' + t.unit : ''}` : ''}`, date }
    }
    const f = findFood(day, a.target)
    if (!f) fail(`No “${a.target}” ${dayWord(date, ctx)}.`)
    if (a.qty != null && a.qty > 0) {
      const ratio = a.qty / (f.qty || 1)
      for (const m of MACROS) if (f[m] != null) f[m] = r1(f[m] * ratio)
      f.qty = a.qty
    }
    let fixed = false
    if (a.kcal != null) { f.kcal = a.kcal; fixed = true }
    if (a.protein != null) { f.protein = a.protein; fixed = true }
    if (a.time) f.at = a.time
    if (fixed) {
      f.estimate = false
      const mem = doc.foods[coreName(f.name)]
      if (mem && !mem.pinned) { for (const m of MACROS) if (f[m] != null) mem[m] = r1(f[m] / (f.qty || 1)); mem.estimate = false }
      if (!mem) learnFood(doc, f, date)
    }
    sortEntries(day, ctx.startHour)
    return { summary: `Changed ${f.name} ${dayWord(date, ctx)} · ${Math.round(f.kcal || 0)} kcal, ${r1(f.protein || 0)} g protein`, date }
  },

  delete_entry(doc, a, ctx) {
    const date = a.date || ctx.today
    const day = dayGet(doc, date)
    if (!day) fail(`Nothing logged ${dayWord(date, ctx)}.`)
    const t = findTracker(doc, a.target)
    if (t && t.kind !== 'food') {
      const ids = day.entries.filter(x => x.t === t.id).map(x => x.id)
      if (!ids.length) fail(`No ${t.name} entry ${dayWord(date, ctx)}.`)
      const gone = new Set(a.all ? ids : [ids[ids.length - 1]])
      day.entries = day.entries.filter(x => !gone.has(x.id))
      return { summary: `Removed ${gone.size} ${t.name} entr${gone.size > 1 ? 'ies' : 'y'} ${dayWord(date, ctx)}`, date }
    }
    const matches = day.food.filter(f => sameFood(f, a.target))
    if (!matches.length) fail(`No “${a.target}” ${dayWord(date, ctx)}.`)
    const gone = new Set((a.all ? matches : [matches[matches.length - 1]]).map(f => f.id))
    day.food = day.food.filter(f => !gone.has(f.id))
    day.entries = day.entries.filter(e => !e.link || !gone.has(e.link))
    return { summary: `Removed ${gone.size} × ${matches[0].name} ${dayWord(date, ctx)}`, date }
  },

  remember_food(doc, a) {
    const f = rememberFood(doc, a)
    return { summary: `Remembered ${f.name}: ${Math.round(f.kcal)} kcal${f.protein != null ? `, ${r1(f.protein)} g protein` : ''} per ${f.serving || 'serving'}` }
  },

  log_weight(doc, a, ctx) {
    return H.log_tracker(doc, { tracker: 'weight', amount: a.kg, date: a.date }, ctx)
  },

  log_sleep(doc, a, ctx) {
    const date = a.date || ctx.today
    const { t, started } = trackerFor(doc, 'sleep', date)
    ensureActive(t, date)
    const day = dayEnsure(doc, date)
    const hours = sleepHours(a.bed, a.wake)
    day.entries = day.entries.filter(x => x.t !== t.id)
    day.entries.push({ id: uid(), t: t.id, at: a.wake, bed: a.bed, wake: a.wake, hours })
    sortEntries(day, ctx.startHour)
    return { summary: `${started ? 'Started tracking Sleep. ' : ''}Slept ${fmtNum(hours)} h (${a.bed} → ${a.wake}) ${dayWord(date, ctx)}`, date }
  },

  log_workout(doc, a, ctx) {
    const date = a.date || ctx.today
    const { t, started } = trackerFor(doc, 'workout', date)
    ensureActive(t, date)
    const day = dayEnsure(doc, date)
    day.entries = day.entries.filter(x => x.t !== t.id)
    const e = { id: uid(), t: t.id, at: defaultTime(date, ctx), status: a.status }
    if (a.type) e.type = a.type
    if (a.minutes) e.minutes = a.minutes
    day.entries.push(e)
    sortEntries(day, ctx.startHour)
    return { summary: `${started ? 'Started tracking Workout. ' : ''}Workout ${a.status}${a.type ? ` (${a.type})` : ''}${a.minutes ? `, ${a.minutes} min` : ''} ${dayWord(date, ctx)}`, date }
  },

  mark_day(doc, a, ctx) {
    const date = a.date || ctx.today
    dayEnsure(doc, date).state = a.state
    return { summary: `${date === ctx.today ? 'Today' : shortDate(date)} marked ${a.state === 'not_logged' ? 'not logged' : a.state}`, date }
  },

  set_goal(doc, a) {
    const k = normName(a.target)
    const macro = { kcal: 'kcal', calorie: 'kcal', energy: 'kcal', protein: 'protein', carb: 'carbs', carbs: 'carbs', carbohydrate: 'carbs', fat: 'fat', fibre: 'fibre', fiber: 'fibre' }[k]
      || (k.startsWith('calorie') ? 'kcal' : null)
    if (macro) {
      doc.goals = { ...(doc.goals || {}), [macro]: a.value }
      return { summary: `Daily ${macro === 'kcal' ? 'calorie' : macro} goal set to ${fmtNum(a.value)}${macro === 'kcal' ? ' kcal' : ' g'}` }
    }
    const t = findTracker(doc, a.target)
    if (!t) fail(`There is no “${a.target}” tracker.`)
    t.goal = a.value
    return { summary: `${t.name} goal set to ${fmtNum(a.value)}${t.unit ? ' ' + t.unit : ''} a day` }
  },

  show_chart(doc, a) {
    const m = resolveMetric(doc, a.metric)
    if (!m) fail(`Nothing called “${a.metric}” to chart.`)
    return { card: { type: 'chart', metric: a.metric, days: a.days || 14 }, summary: `${m.label}, last ${a.days || 14} days` }
  },

  show_summary(doc, a) {
    return { card: { type: 'summary', days: a.days || 7 }, summary: `Last ${a.days || 7} days` }
  }
}

function sameFood(f, name) {
  const q = coreName(name)
  const n = coreName(f.name)
  return n === q || n.split(' ').includes(q) || q.split(' ').every(w => n.split(' ').includes(w))
}

function findFood(day, name) {
  return day.food.filter(f => sameFood(f, name)).pop() || null
}

/**
 * Apply validated actions to a copy of `doc`.
 * ctx = { today, now: Date, startHour, userText?, via? }
 * Returns { doc, results: [{ ok, name, summary, warn?, error?, card?, date? }], changed }
 */
export function applyActions(doc, actions, ctx) {
  const next = clone(doc)
  const results = []
  let changed = false
  for (const action of actions) {
    const h = H[action.name]
    if (!h) { results.push({ ok: false, name: action.name, error: `Unknown action ${action.name}` }); continue }
    try {
      const r = h(next, action.args || {}, ctx)
      results.push({ ok: true, name: action.name, ...r })
      if (!READ_ONLY.has(action.name)) changed = true
    } catch (e) {
      if (!(e instanceof ActionError)) throw e
      results.push({ ok: false, name: action.name, error: e.message })
    }
  }
  if (changed) next.updatedAt = new Date().toISOString()
  return { doc: changed ? next : doc, results, changed }
}

/** Confirm-card lines: plain summary per action plus a dry-run preview of what would change. */
export function previewActions(doc, actions, ctx) {
  const { results } = applyActions(doc, actions, ctx)
  return actions.map((a, i) => ({
    action: a,
    text: describe(a, TOOLS),
    preview: results[i]?.ok ? (results[i].detail ?? results[i].summary) : null,
    items: results[i]?.ok ? results[i].items || null : null,
    warn: results[i]?.warn || null,
    error: results[i]?.ok ? null : results[i]?.error,
    readOnly: READ_ONLY.has(a.name)
  }))
}

export { makeTracker }
