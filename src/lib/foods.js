// Food database lookups and food memory. Every logged food is learnt (per-serving macros, how
// often, at what time, in which meal slot), so repeat foods become one word or one tap.
import db from '../data/foods.json'
import { normName, uid } from './model.js'
import { daysBetween } from './dates.js'

export const MACROS = ['kcal', 'protein', 'carbs', 'fat', 'fibre']

export const FOOD_DB = db.rows.map(r => ({
  name: r[0], serving: r[1], kcal: r[2], protein: r[3], carbs: r[4], fat: r[5], fibre: r[6],
  aliases: r[7], diet: r[8], caffeineMg: r[9], key: normName(r[0])
}))

const FILLER = new Set(['my', 'usual', 'the', 'a', 'an', 'some', 'of', 'one', 'had', 'ate', 'drank', 'have', 'log', 'with', 'regular', 'normal', 'cup', 'glass', 'bowl', 'plate', 'piece', 'pieces', 'serving', 'servings'])

/** Name reduced to the words that matter: "my usual shake" -> "shake". */
export function coreName(s) {
  const words = normName(s).split(' ').filter(w => w && !FILLER.has(w))
  return words.join(' ') || normName(s)
}

function tokens(s) { return coreName(s).split(' ').filter(Boolean) }

function scoreMatch(query, cand) {
  const q = coreName(query)
  if (!q) return 0
  const names = [cand.name, ...(cand.aliases || [])].map(coreName)
  if (names.includes(q)) return 100
  if (names.some(n => n.replace(/ /g, '') === q.replace(/ /g, ''))) return 95
  const qt = tokens(query)
  let best = 0
  for (const n of names) {
    const nt = n.split(' ')
    const hit = qt.filter(t => nt.includes(t)).length
    if (!hit) continue
    // all query words present in a candidate name: strong; partial: weak
    const s = hit === qt.length ? 60 + 20 * (hit / nt.length) : 20 * (hit / qt.length) * (hit / nt.length)
    best = Math.max(best, s)
  }
  return best
}

/** Best database entry for a name, or null. */
export function lookupDb(name, minScore = 55) {
  const n = normName(name)
  const exact = FOOD_DB.find(f => f.key === n)
  if (exact) return exact
  let best = null, bestScore = 0
  for (const f of FOOD_DB) {
    const s = scoreMatch(name, f)
    if (s > bestScore) { best = f; bestScore = s }
  }
  return bestScore >= minScore ? best : null
}

/** Remembered food for a name ("my usual shake" finds "whey shake"), or null. */
export function findMemory(doc, name, minScore = 55) {
  const n = normName(name)
  const exact = Object.values(doc.foods || {}).find(f => normName(f.name) === n)
  if (exact) return exact
  let best = null, bestScore = 0
  for (const [key, f] of Object.entries(doc.foods || {})) {
    const s = scoreMatch(name, { name: f.name, aliases: [...(f.aliases || []), key] })
    if (s > bestScore || (s === bestScore && s > 0 && (f.count || 0) > (best?.count || 0))) { best = f; bestScore = s }
  }
  return bestScore >= minScore ? best : null
}

const round1 = n => (n == null ? null : Math.round(n * 10) / 10)

function scaled(src, qty) {
  const o = {}
  for (const m of MACROS) o[m] = src[m] == null ? null : round1(src[m] * qty)
  return o
}

/**
 * Turn a food item (from the AI, a quick command or a label) into a full food entry.
 * Order: remembered food > food database > values given > unknown ("estimate - tap to fix").
 * `trustGiven` (the user typed the numbers themselves) puts given values first.
 */
export function resolveFood(doc, item, { trustGiven = false } = {}) {
  const qty = Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 1
  const given = MACROS.some(m => Number.isFinite(item[m]))
  const givenVals = () => {
    const o = {}
    for (const m of MACROS) o[m] = Number.isFinite(item[m]) ? round1(item[m]) : null
    return o
  }
  const base = { id: uid(), name: String(item.name || 'Food').trim(), qty, slot: item.slot || null, at: item.at || null }
  if (given && trustGiven) return { ...base, ...givenVals(), source: 'typed', estimate: false }
  const mem = findMemory(doc, base.name)
  if (mem) return { ...base, name: mem.name, ...scaled(mem, qty), serving: mem.serving || null, source: 'memory', estimate: !!mem.estimate, key: mem.key }
  const d = lookupDb(base.name)
  if (d) return { ...base, name: d.name, ...scaled(d, qty), serving: d.serving, source: 'database', estimate: false, key: d.key, caffeineMg: d.caffeineMg ? d.caffeineMg * qty : 0 }
  if (given) return { ...base, ...givenVals(), source: 'ai', estimate: true }
  return { ...base, kcal: null, protein: null, carbs: null, fat: null, fibre: null, source: 'unknown', estimate: true }
}

/** Learn from a logged food: per-serving macros, count, last day, hour and slot. */
export function learnFood(doc, entry, iso) {
  if (!entry || entry.kcal == null) return null
  const key = coreName(entry.name)
  if (!key) return null
  const qty = entry.qty > 0 ? entry.qty : 1
  const prev = doc.foods[key]
  const f = prev || { key, name: entry.name, aliases: [], serving: entry.serving || null, count: 0, hours: Array(24).fill(0), slots: {} }
  if (!prev || !f.pinned) {
    for (const m of MACROS) f[m] = entry[m] == null ? (f[m] ?? null) : round1(entry[m] / qty)
    f.estimate = !!entry.estimate
    if (entry.serving) f.serving = entry.serving
  }
  f.count = (f.count || 0) + 1
  f.lastUsed = iso
  if (entry.at) {
    const h = Number(entry.at.split(':')[0])
    if (h >= 0 && h < 24) { f.hours = f.hours && f.hours.length === 24 ? f.hours : Array(24).fill(0); f.hours[h]++ }
  }
  if (entry.slot) f.slots = { ...(f.slots || {}), [entry.slot]: ((f.slots || {})[entry.slot] || 0) + 1 }
  doc.foods[key] = f
  return f
}

/** Save a food the user describes ("remember my shake is 1 scoop whey + 300 ml milk, 280 kcal, 33 g protein"). */
export function rememberFood(doc, spec) {
  const key = coreName(spec.name)
  const prev = doc.foods[key] || { count: 0, hours: Array(24).fill(0), slots: {} }
  const f = { ...prev, key, name: String(spec.name).trim(), aliases: [...new Set([...(prev.aliases || []), ...(spec.aliases || [])])], pinned: true, estimate: false }
  for (const m of MACROS) if (Number.isFinite(spec[m])) f[m] = round1(spec[m])
  if (spec.serving) f.serving = spec.serving
  doc.foods[key] = f
  return f
}

/** How well a food fits the current hour (0..1), from the hours it was logged at before. */
function hourAffinity(f, hour) {
  const h = f.hours || []
  const total = h.reduce((s, x) => s + x, 0)
  if (!total) return 0
  let near = 0
  for (let d = -1; d <= 1; d++) near += (h[(hour + d + 24) % 24] || 0) * (d === 0 ? 1 : 0.6)
  return Math.min(1, near / total)
}

/** Remembered foods ranked for quick chips: frequency, time of day, recency. */
export function rankFoods(doc, now = new Date(), today) {
  const hour = now.getHours()
  return Object.values(doc.foods || {})
    .map(f => {
      const days = f.lastUsed && today ? Math.max(0, daysBetween(f.lastUsed, today)) : 30
      const score = Math.log2(1 + (f.count || 0)) * 2 + hourAffinity(f, hour) * 3 + 1 / (1 + days / 7) + (f.pinned ? 0.5 : 0)
      return { f, score }
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.f)
}

/** The compact "Remembered:" line for the AI's system text (top foods, per serving). */
export function memoryLine(doc, now, today, n = 8) {
  return rankFoods(doc, now, today).slice(0, n)
    .filter(f => f.kcal != null)
    .map(f => `${f.name}${f.serving ? ' (' + f.serving + ')' : ''} ${Math.round(f.kcal)}kcal ${round1(f.protein || 0)}p`)
    .join('; ')
}

const SLOT_BY_HOUR = [
  [5, 10, 'Breakfast'], [10, 12, 'Mid-morning'], [12, 15, 'Lunch'], [15, 17, 'Snack'], [17, 20, 'Evening'], [20, 23, 'Dinner']
]

/** Meal slot for a time, preferring the slot this food is usually eaten in. */
export function guessSlot(hour, food) {
  if (food && food.slots) {
    const top = Object.entries(food.slots).sort((a, b) => b[1] - a[1])[0]
    if (top && top[1] >= 2 && hourAffinity(food, hour) >= 0.3) return top[0]
  }
  for (const [a, b, s] of SLOT_BY_HOUR) if (hour >= a && hour < b) return s
  return 'Before bed'
}

export function searchFoods(doc, q, limit = 30) {
  const all = [
    ...Object.values(doc.foods || {}).map(f => ({ ...f, from: 'memory' })),
    ...FOOD_DB.filter(f => !(doc.foods || {})[f.key]).map(f => ({ ...f, from: 'database' }))
  ]
  if (!q || !q.trim()) return all.slice(0, limit)
  return all.map(f => {
    const s = scoreMatch(q, f) + (normName(f.name).includes(normName(q)) ? 30 : 0)
    return { f, s: s > 10 && f.from === 'memory' ? s + 40 : s }
  }).filter(x => x.s > 10).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.f)
}
