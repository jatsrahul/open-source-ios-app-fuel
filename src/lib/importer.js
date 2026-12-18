// Import and export. Import takes Fuel's own backup, or the older single-page tracker's export
// ({days:{date:{meals, water, cigs, ...}}, profile}). Imported entries get stable ids, so
// importing the same file twice does not double anything.
import { clone, dayEnsure, findTracker, migrate, trackerFromTemplate, makeTracker, isNewer, SCHEMA, normName } from './model.js'
import { isIso, sleepHours } from './dates.js'
import { learnFood } from './foods.js'

export function detectFormat(raw) {
  if (!raw || typeof raw !== 'object') return null
  if (raw.schema && Array.isArray(raw.trackers) && raw.days) return 'fuel'
  if (raw.days && typeof raw.days === 'object' && Object.values(raw.days).some(d => d && typeof d === 'object' &&
    ('meals' in d || 'cigs' in d || 'water' in d || 'workout' in d || 'supps' in d || 'notLogged' in d || 'closed' in d || 'weightKg' in d))) return 'legacy'
  return null
}

function toClock(at) {
  if (!at) return null
  if (/^\d{1,2}:\d{2}/.test(at)) return at.slice(0, 5).padStart(5, '0')
  const d = new Date(at)
  if (Number.isNaN(d.getTime())) return null
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const num = v => (v === true ? 1 : Number.isFinite(Number(v)) ? Number(v) : null)

function ensureTracker(doc, key, spec, date) {
  let t = findTracker(doc, spec ? spec.name : key)
  if (!t) {
    t = spec ? makeTracker({ ...spec, id: spec.id }, date) : trackerFromTemplate(key, date)
    doc.trackers.push(t)
  }
  if (date < t.periods[0].start) t.periods[0].start = date
  return t
}

function addEntry(day, e) {
  if (day.entries.some(x => x.id === e.id)) return 0
  day.entries.push(e)
  return 1
}

/** Map the older tracker's export into Fuel. Returns { doc, report }. */
export function importLegacy(doc, raw) {
  const next = clone(doc)
  const report = { days: 0, foods: 0, entries: 0, kind: 'legacy' }
  const dates = Object.keys(raw.days || {}).filter(isIso).sort()
  for (const date of dates) {
    const d = raw.days[date]
    if (!d || typeof d !== 'object') continue
    const day = dayEnsure(next, date)
    report.days++
    if (d.notLogged) day.state = 'not_logged'
    else if (d.closed) day.state = 'closed'
    ;(Array.isArray(d.meals) ? d.meals : []).forEach((m, i) => {
      if (!m || !m.name) return
      const id = `imp-${date}-m${i}`
      if (day.food.some(f => f.id === id)) return
      const f = {
        id, name: String(m.name).trim(), qty: 1,
        kcal: num(m.kcal), protein: num(m.p ?? m.protein), carbs: num(m.c ?? m.carbs), fat: num(m.f ?? m.fat), fibre: num(m.fib ?? m.fibre ?? m.fiber),
        slot: m.slot || null, at: toClock(m.at), source: 'import', via: m.source || 'import', estimate: m.kcal == null
      }
      day.food.push(f)
      learnFood(next, f, date)
      report.foods++
    })
    const water = num(d.water)
    if (water) {
      const t = ensureTracker(next, 'water', null, date)
      report.entries += addEntry(day, { id: `imp-${date}-water`, t: t.id, at: null, amount: water <= 20 ? water * 250 : water })
    }
    const reg = num(d.cigsRegular), small = num(d.cigsSmall), total = num(d.cigs)
    if (reg || small || total) {
      const t = ensureTracker(next, 'cigarettes', null, date)
      const note = d.cigsNote ? String(d.cigsNote) : undefined
      if (reg || small) {
        if (reg) report.entries += addEntry(day, { id: `imp-${date}-cig-r`, t: t.id, at: null, amount: reg, variant: 'regular', ...(note ? { note } : {}) })
        if (small) report.entries += addEntry(day, { id: `imp-${date}-cig-s`, t: t.id, at: null, amount: small, variant: 'small', ...(note && !reg ? { note } : {}) })
        const rest = total != null ? total - (reg || 0) - (small || 0) : 0
        if (rest > 0) report.entries += addEntry(day, { id: `imp-${date}-cig-o`, t: t.id, at: null, amount: rest, variant: 'regular' })
      } else {
        report.entries += addEntry(day, { id: `imp-${date}-cig`, t: t.id, at: null, amount: total, variant: 'regular', ...(note ? { note } : {}) })
      }
    } else if (d.cigsNote) {
      const t = ensureTracker(next, 'cigarettes', null, date)
      report.entries += addEntry(day, { id: `imp-${date}-cig-n`, t: t.id, at: null, amount: 0, variant: 'regular', note: String(d.cigsNote) })
    }
    const caf = num(d.caffeine)
    if (caf) {
      const t = ensureTracker(next, 'caffeine', null, date)
      report.entries += addEntry(day, { id: `imp-${date}-caf`, t: t.id, at: null, amount: caf })
    }
    const w = num(d.weightKg ?? d.weight)
    if (w) {
      const t = ensureTracker(next, 'weight', null, date)
      report.entries += addEntry(day, { id: `imp-${date}-wt`, t: t.id, at: null, amount: w })
    }
    if (d.sleep && (d.sleep.hours || (d.sleep.bed && d.sleep.wake))) {
      const t = ensureTracker(next, 'sleep', null, date)
      const bed = toClock(d.sleep.bed), wake = toClock(d.sleep.wake)
      const hours = num(d.sleep.hours) || (bed && wake ? sleepHours(bed, wake) : null)
      report.entries += addEntry(day, { id: `imp-${date}-sl`, t: t.id, at: wake, bed, wake, hours })
    }
    if (d.workout && ['done', 'partial', 'skipped'].includes(d.workout.status)) {
      const t = ensureTracker(next, 'workout', null, date)
      const e = { id: `imp-${date}-wo`, t: t.id, at: null, status: d.workout.status }
      if (d.workout.type) e.type = String(d.workout.type)
      if (num(d.workout.mins ?? d.workout.minutes)) e.minutes = num(d.workout.mins ?? d.workout.minutes)
      report.entries += addEntry(day, e)
    }
    const supps = d.supps && typeof d.supps === 'object' ? Object.entries(d.supps).filter(([, v]) => v).map(([k]) => k) : []
    if (supps.length) {
      const t = ensureTracker(next, 'supplements', null, date)
      for (const s of supps) {
        const known = t.items.find(i => normName(i) === normName(s))
        if (!known) t.items.push(s)
        report.entries += addEntry(day, { id: `imp-${date}-sup-${normName(s).replace(/ /g, '-')}`, t: t.id, at: null, item: known || s })
      }
    }
    if (d.nrt && typeof d.nrt === 'object') {
      const parts = ['patch', 'gum'].map(k => [k, num(d.nrt[k])]).filter(([, v]) => v)
      if (parts.length) {
        const t = ensureTracker(next, null, { id: 'nrt', name: 'Nicotine replacement', kind: 'count', color: 'plum', icon: 'dot', variants: [{ id: 'patch', name: 'Patch' }, { id: 'gum', name: 'Gum' }] }, date)
        for (const [k, v] of parts) report.entries += addEntry(day, { id: `imp-${date}-nrt-${k}`, t: t.id, at: null, amount: v, variant: k })
      }
    }
    const vc = d.vitC
    if (vc) {
      const t = ensureTracker(next, null, { id: 'vitamin-c', name: 'Vitamin C food', kind: 'check', color: 'haldi', icon: 'dot' }, date)
      report.entries += addEntry(day, { id: `imp-${date}-vc`, t: t.id, at: null, amount: 1, ...(typeof vc === 'string' ? { note: vc } : {}) })
    }
  }
  const p = raw.profile && typeof raw.profile === 'object' ? raw.profile : {}
  const prof = next.profile
  const setNum = (k, v) => { const n = num(v); if (n && !prof[k]) prof[k] = n }
  setNum('age', p.age)
  setNum('heightCm', p.heightCm ?? p.height)
  setNum('weightKg', p.weightKg ?? p.weight)
  const sex = String(p.sex || p.gender || '').toLowerCase()
  if (!prof.sex && (sex.startsWith('m') || sex.startsWith('f'))) prof.sex = sex.startsWith('m') ? 'male' : 'female'
  const goal = String(p.goal || '').toLowerCase()
  if (goal) prof.goal = /recomp/.test(goal) ? 'recomp' : /cut|loss|lose/.test(goal) ? 'cut' : /gain|bulk/.test(goal) ? 'gain' : /maint/.test(goal) ? 'maintain' : prof.goal
  const diet = String(p.diet || '').toLowerCase()
  if (diet) prof.diet = /vegan/.test(diet) ? 'vegan' : /egg/.test(diet) ? 'eggetarian' : /non/.test(diet) ? 'nonveg' : /veg/.test(diet) ? 'veg' : prof.diet
  if (Number.isFinite(Number(p.dayStartHour))) prof.dayStartHour = Number(p.dayStartHour)
  for (const day of Object.values(next.days)) {
    day.food.sort((a, b) => String(a.at || '99').localeCompare(String(b.at || '99')))
  }
  next.updatedAt = new Date().toISOString()
  return { doc: next, report }
}

/** Import any supported JSON. Fuel backups replace the document (after the UI confirms). */
export function importJson(doc, raw, today) {
  const kind = detectFormat(raw)
  if (kind === 'fuel') {
    if (isNewer(raw)) throw new Error('This backup is from a newer version of Fuel. Update Fuel first.')
    const d = migrate(raw, today)
    return { doc: d, report: { kind: 'fuel', days: Object.keys(d.days).length, foods: Object.keys(d.foods).length, entries: 0 } }
  }
  if (kind === 'legacy') return importLegacy(doc, raw)
  throw new Error('This file is not a Fuel backup or a supported tracker export.')
}

export function exportJson(doc) {
  return JSON.stringify({ ...doc, schema: SCHEMA, exportedAt: new Date().toISOString(), app: 'Fuel' }, null, 1)
}

const csvCell = v => {
  if (v == null) return ''
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** One row per food or tracker entry. */
export function exportCsv(doc) {
  const rows = [['date', 'time', 'type', 'name', 'amount', 'unit', 'variant', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'slot', 'note', 'day_state']]
  const byId = Object.fromEntries(doc.trackers.map(t => [t.id, t]))
  for (const date of Object.keys(doc.days).sort()) {
    const day = doc.days[date]
    for (const f of day.food) rows.push([date, f.at, 'food', f.name, f.qty, f.serving || 'serving', '', f.kcal, f.protein, f.carbs, f.fat, f.fibre, f.slot, f.estimate ? 'estimate' : '', day.state])
    for (const e of day.entries) {
      const t = byId[e.t]
      const name = t ? t.name : e.t
      let amount = e.amount, unit = t?.unit || '', variant = e.variant || e.item || ''
      if (t?.kind === 'sleep') { amount = e.hours; unit = 'h'; variant = `${e.bed || ''}-${e.wake || ''}` }
      if (t?.kind === 'workout') { amount = e.minutes ?? ''; unit = 'min'; variant = [e.status, e.type].filter(Boolean).join(' ') }
      rows.push([date, e.at, 'tracker', name, amount, unit, variant, '', '', '', '', '', '', e.note || '', day.state])
    }
    if (!day.food.length && !day.entries.length && day.state !== 'open') rows.push([date, '', 'day', '', '', '', '', '', '', '', '', '', '', '', day.state])
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n'
}
