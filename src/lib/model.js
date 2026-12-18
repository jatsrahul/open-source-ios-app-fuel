// Fuel's data: one versioned JSON document. Everything the app knows lives here.
//
// doc = {
//   schema, createdAt, updatedAt,
//   profile: { age, sex, heightCm, weightKg, activity, goal, diet, workoutDays:[0-6], dayStartHour, onboarded },
//   goals: { kcal, protein, carbs, fat, fibre }   // manual overrides; empty = computed (targets.js)
//   trackers: [Tracker], foods: { key: FoodMemory }, days: { 'YYYY-MM-DD': Day }, settings: { theme }
// }
// Tracker = { id, name, kind, unit, goal, goalDir, agg, step, variants, presets, items, aliases,
//             color, icon, template, periods:[{start, end|null}] }
// Day = { state: 'open'|'closed'|'not_logged', food: [FoodEntry], entries: [Entry] }
//
// Trackers are switched on and off with periods. Starting or stopping one only opens or closes a
// period from a given date; days already recorded are never rewritten, and stopped trackers keep
// their history.
import { addDays, isIso } from './dates.js'

export const SCHEMA = 1
export const KINDS = ['count', 'amount', 'check', 'duration', 'note']
export const ALL_KINDS = [...KINDS, 'food', 'sleep', 'workout']
export const SLOTS = ['Breakfast', 'Mid-morning', 'Lunch', 'Evening', 'Snack', 'Pre-workout', 'Post-workout', 'Dinner', 'Before bed']
export const COLORS = ['methi', 'haldi', 'toor', 'steel', 'leaf', 'chili', 'plum', 'teal']

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
export const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)))

/** Lower-case, no punctuation, single spaces, simple singular: "Rotis!" -> "roti". */
export function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9\u0900-\u097f ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ')
}

// ---- tracker templates -------------------------------------------------------------------

export const TEMPLATES = {
  food: { name: 'Food', kind: 'food', unit: 'kcal', color: 'haldi', icon: 'plate', aliases: ['meal', 'meals', 'calories', 'kcal'] },
  water: { name: 'Water', kind: 'amount', unit: 'ml', goal: 2500, goalDir: 'min', step: 250, color: 'steel', icon: 'drop',
    presets: [{ name: 'Glass', amount: 250 }, { name: 'Bottle', amount: 500 }], aliases: ['h2o'] },
  weight: { name: 'Weight', kind: 'amount', unit: 'kg', agg: 'last', step: 0.1, color: 'leaf', icon: 'scale', aliases: ['body weight', 'bodyweight'] },
  sleep: { name: 'Sleep', kind: 'sleep', unit: 'h', goal: 7.5, goalDir: 'min', color: 'plum', icon: 'moon', aliases: ['slept'] },
  workout: { name: 'Workout', kind: 'workout', color: 'methi', icon: 'dumbbell', aliases: ['gym', 'training', 'exercise'] },
  supplements: { name: 'Supplements', kind: 'check', color: 'teal', icon: 'pill', aliases: ['supps', 'supplement', 'vitamins'],
    items: ['Multivitamin', 'Vitamin D', 'B12', 'Omega-3', 'Probiotic', 'Creatine'] },
  cigarettes: { name: 'Cigarettes', kind: 'count', unit: '', goalDir: 'max', step: 1, color: 'chili', icon: 'smoke',
    variants: [{ id: 'regular', name: 'Regular' }, { id: 'small', name: 'Small' }], aliases: ['cig', 'cigs', 'cigarette', 'smoke', 'smokes'] },
  caffeine: { name: 'Caffeine', kind: 'amount', unit: 'mg', goal: 400, goalDir: 'max', step: 40, color: 'toor', icon: 'cup',
    presets: [{ name: 'Tea', amount: 40 }, { name: 'Coffee', amount: 95 }, { name: 'Espresso', amount: 63 }, { name: 'Green tea', amount: 30 }],
    aliases: ['caffeine mg'] }
}
export const DEFAULT_TEMPLATES = ['food', 'water', 'weight', 'sleep', 'workout', 'supplements']

export function makeTracker(spec, from) {
  const t = {
    id: spec.id || uid(),
    name: String(spec.name || 'Tracker').trim().slice(0, 40),
    kind: ALL_KINDS.includes(spec.kind) ? spec.kind : 'count',
    unit: spec.unit ?? (spec.kind === 'duration' ? 'min' : ''),
    goal: Number.isFinite(spec.goal) ? spec.goal : null,
    goalDir: spec.goalDir || 'min',
    agg: spec.agg || 'sum',
    step: spec.step || (spec.kind === 'duration' ? 15 : 1),
    variants: (spec.variants || []).map(v => (typeof v === 'string' ? { id: normName(v).replace(/ /g, '-'), name: v } : { ...v })),
    presets: (spec.presets || []).map(p => ({ ...p })),
    items: [...(spec.items || [])],
    aliases: [...(spec.aliases || [])],
    color: spec.color || COLORS[Math.floor(Math.random() * COLORS.length)],
    icon: spec.icon || 'dot',
    template: spec.template || null,
    periods: [{ start: from, end: null }]
  }
  return t
}

export function trackerFromTemplate(key, from) {
  return makeTracker({ ...TEMPLATES[key], id: key, template: key }, from)
}

export function emptyDoc(today) {
  return {
    schema: SCHEMA,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    profile: {
      age: null, sex: null, heightCm: null, weightKg: null, activity: 'light', goal: 'recomp', diet: 'veg',
      workoutDays: [1, 3, 5], dayStartHour: 4, onboarded: false
    },
    goals: {},
    trackers: [trackerFromTemplate('food', today)],
    foods: {},
    days: {},
    settings: { theme: 'system' }
  }
}

// ---- migration / repair ------------------------------------------------------------------

// Future schema changes go here as { [fromVersion]: doc => doc }; each step bumps doc.schema.
export const MIGRATIONS = {}

/** True for a document written by a newer Fuel: this build must not overwrite it. */
export const isNewer = raw => !!raw && Number(raw.schema) > SCHEMA

/**
 * Bring any stored document up to the current schema and repair what a bad write or an older
 * build could have left behind. Never throws. A document from a NEWER Fuel is returned as is
 * (check isNewer first and open it read-only).
 */
export function migrate(raw, today) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyDoc(today)
  if (isNewer(raw)) return raw
  let doc = clone(raw)
  let v = Number(doc.schema) || 1
  while (v < SCHEMA && MIGRATIONS[v]) { doc = MIGRATIONS[v](doc); v++ }
  const base = emptyDoc(today)
  doc.schema = SCHEMA
  doc.profile = { ...base.profile, ...(doc.profile || {}) }
  doc.goals = doc.goals && typeof doc.goals === 'object' ? doc.goals : {}
  doc.settings = { ...base.settings, ...(doc.settings || {}) }
  doc.foods = doc.foods && typeof doc.foods === 'object' ? doc.foods : {}
  doc.days = doc.days && typeof doc.days === 'object' ? doc.days : {}
  const seen = new Set()
  doc.trackers = (Array.isArray(doc.trackers) ? doc.trackers : []).filter(t => t && t.id && !seen.has(t.id) && seen.add(t.id)).map(t => {
    const periods = Array.isArray(t.periods) && t.periods.length ? t.periods.filter(p => p && isIso(p.start))
      : [{ start: isIso(t.startDate) ? t.startDate : today, end: isIso(t.endDate) ? t.endDate : null }]
    const fixed = { ...makeTracker({ ...t, periods: undefined }, today), id: t.id, color: t.color || 'methi' }
    fixed.periods = periods.length ? periods : [{ start: today, end: null }]
    return fixed
  })
  if (!doc.trackers.some(t => t.kind === 'food')) doc.trackers.unshift(trackerFromTemplate('food', today))
  for (const [k, day] of Object.entries(doc.days)) {
    if (!isIso(k) || !day || typeof day !== 'object') { delete doc.days[k]; continue }
    day.state = ['open', 'closed', 'not_logged'].includes(day.state) ? day.state : 'open'
    day.food = (Array.isArray(day.food) ? day.food : []).filter(f => f && f.name).map(f => ({ id: f.id || uid(), ...f }))
    day.entries = (Array.isArray(day.entries) ? day.entries : []).filter(e => e && e.t).map(e => ({ id: e.id || uid(), ...e }))
  }
  return doc
}

// ---- trackers ----------------------------------------------------------------------------

export const trackerStart = t => t.periods[0]?.start
export const trackerEnd = t => t.periods[t.periods.length - 1]?.end ?? null
export const isRunning = t => trackerEnd(t) === null

export function activeOn(t, iso) {
  return t.periods.some(p => p.start <= iso && (p.end === null || iso <= p.end))
}

export function activeTrackers(doc, iso) {
  return doc.trackers.filter(t => activeOn(t, iso))
}

/** Find a tracker by id, name, alias, template or a close spelling. */
export function findTracker(doc, name) {
  if (!name) return null
  const n = normName(name)
  const list = doc.trackers
  return list.find(t => t.id === name) ||
    list.find(t => normName(t.name) === n) ||
    list.find(t => (t.aliases || []).some(a => normName(a) === n)) ||
    list.find(t => t.template && normName(t.template) === n) ||
    list.find(t => normName(t.name).startsWith(n) && n.length >= 3) ||
    null
}

/** Start (or restart) a tracker from `from`. Earlier days stay exactly as they were. */
export function startTracker(doc, spec, from) {
  const existing = findTracker(doc, spec.name)
  if (existing) {
    const last = existing.periods[existing.periods.length - 1]
    if (last.end === null) {
      if (last.start > from) last.start = from // starting earlier than planned only extends forward-looking range
      return existing
    }
    if (last.end >= addDays(from, -1)) last.end = null // stopped yesterday or later: just continue
    else existing.periods.push({ start: from, end: null })
    if (Number.isFinite(spec.goal)) existing.goal = spec.goal
    return existing
  }
  const key = Object.keys(TEMPLATES).find(k => normName(k) === normName(spec.name) ||
    (TEMPLATES[k].aliases || []).some(a => normName(a) === normName(spec.name)))
  const t = key && !doc.trackers.some(x => x.id === key)
    ? trackerFromTemplate(key, from)
    : makeTracker(spec, from)
  if (Number.isFinite(spec.goal)) t.goal = spec.goal
  if (spec.unit) t.unit = spec.unit
  if (spec.variants && spec.variants.length && !key) t.variants = makeTracker({ variants: spec.variants }, from).variants
  doc.trackers.push(t)
  return t
}

/**
 * Stop a tracker from `from` (the first day it is no longer tracked). If that day already has
 * entries for it, the day is kept inside the period, so nothing logged disappears from view.
 */
export function stopTracker(doc, name, from) {
  const t = findTracker(doc, name)
  if (!t) return null
  const last = t.periods[t.periods.length - 1]
  if (last.end !== null) return t
  const hasEntries = (dayGet(doc, from)?.entries || []).some(e => e.t === t.id) ||
    (t.kind === 'food' && (dayGet(doc, from)?.food || []).length > 0)
  let end = hasEntries ? from : addDays(from, -1)
  if (end < last.start) {
    // stopped before it ever began: remove an empty period rather than make an impossible one
    if (t.periods.length > 1) { t.periods.pop(); return t }
    end = last.start
  }
  last.end = end
  return t
}

// ---- days --------------------------------------------------------------------------------

export const dayGet = (doc, iso) => doc.days[iso] || null

export function dayEnsure(doc, iso) {
  if (!doc.days[iso]) doc.days[iso] = { state: 'open', food: [], entries: [] }
  return doc.days[iso]
}

export function foodTotals(day) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, count: 0 }
  for (const f of day?.food || []) {
    t.kcal += f.kcal || 0; t.protein += f.protein || 0; t.carbs += f.carbs || 0; t.fat += f.fat || 0; t.fibre += f.fibre || 0
    t.count++
  }
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre']) t[k] = Math.round(t[k] * 10) / 10
  return t
}

const WORKOUT_SCORE = { done: 1, partial: 0.5, skipped: 0 }

/** A tracker's value for one day, or null when nothing was recorded. */
export function dayValue(doc, t, iso, variant) {
  const day = dayGet(doc, iso)
  if (!day) return null
  if (t.kind === 'food') return day.food.length ? foodTotals(day).kcal : null
  const es = day.entries.filter(e => e.t === t.id && (!variant || e.variant === variant))
  if (!es.length) return null
  switch (t.kind) {
    case 'sleep': return es[es.length - 1].hours ?? null
    case 'workout': return WORKOUT_SCORE[es[es.length - 1].status] ?? null
    case 'check': return t.items.length ? new Set(es.map(e => e.item)).size : 1
    case 'note': return es.length
    default:
      if (t.agg === 'last') return es[es.length - 1].amount ?? null
      return Math.round(es.reduce((s, e) => s + (Number(e.amount) || 0), 0) * 100) / 100
  }
}

export function entriesFor(doc, t, iso) {
  return (dayGet(doc, iso)?.entries || []).filter(e => e.t === t.id)
}

export function dayState(doc, iso) {
  return dayGet(doc, iso)?.state || 'open'
}

export function hasData(day) {
  return !!day && (day.food.length > 0 || day.entries.length > 0)
}

export function fmtNum(n, dp = 1) {
  if (n == null || !Number.isFinite(n)) return '–'
  const r = Math.round(n * 10 ** dp) / 10 ** dp
  return String(r)
}

export function fmtValue(t, v) {
  if (v == null) return '–'
  if (t.kind === 'workout') return v === 1 ? 'Done' : v === 0.5 ? 'Partial' : 'Skipped'
  if (t.kind === 'sleep') return `${fmtNum(v)} h`
  if (t.kind === 'food') return `${Math.round(v)} kcal`
  if (t.kind === 'check' && !t.items.length) return 'Yes'
  if (t.kind === 'check') return `${v}/${t.items.length}`
  return `${fmtNum(v, t.unit === 'kg' ? 1 : 0)}${t.unit ? ' ' + t.unit : ''}`
}
