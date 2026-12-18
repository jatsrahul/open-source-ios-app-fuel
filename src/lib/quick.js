// Quick commands: a small offline parser for the most common things, so the chat bar works
// without any AI ("tea", "2 cigarettes", "+1 small cig", "water 500 ml", "weight 74.6",
// "slept 1:30 to 9", "gym done", "close day", remembered food names). It only answers when it
// understands the WHOLE message; anything else goes to the AI.
import { findTracker, normName, TEMPLATES } from './model.js'
import { addDays } from './dates.js'
import { findMemory, lookupDb, coreName } from './foods.js'

const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, another: 1 }
const NUM = '(\\d+(?:[.,]\\d+)?|(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|half|another)(?=\\s))'
const num = s => (s == null ? null : WORDS[s] ?? parseFloat(String(s).replace(',', '.')))

/** "1:30", "1.30", "130am", "9", "11 pm" -> "HH:MM" (24h). */
export function parseClock(s) {
  const m = String(s).trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/)
  if (!m) return null
  let h = Number(m[1]); const min = Number(m[2] || 0)
  if (h > 23 || min > 59) return null
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

function trackerByWords(doc, words) {
  // longest tail of the phrase that names a tracker (or a built-in template); the rest is the variant
  const parts = words.split(' ')
  for (let i = 0; i < parts.length; i++) {
    const name = parts.slice(i).join(' ')
    const variant = parts.slice(0, i).join(' ') || null
    const t = findTracker(doc, name)
    if (t && t.kind !== 'food' && normName(name).length >= 3) return { t, variant, name }
    const key = Object.keys(TEMPLATES).find(k => k !== 'food' && (normName(k) === normName(name) || (TEMPLATES[k].aliases || []).some(a => normName(a) === normName(name))))
    if (key) return { t: { ...TEMPLATES[key], id: key, items: TEMPLATES[key].items || [], variants: TEMPLATES[key].variants || [] }, variant, name: TEMPLATES[key].name }
  }
  return null
}

function supplementItem(doc, words) {
  const t = findTracker(doc, 'supplements') || doc.trackers.find(x => x.kind === 'check' && x.items.length)
  if (!t) return null
  const n = normName(words.replace(/^(?:took|take|taken)\s+/, '').replace(/\s+(?:taken|done)$/, ''))
  const item = t.items.find(i => normName(i) === n)
  return item ? { tracker: t.name, variant: item } : null
}

function parsePart(doc, raw, ctx) {
  let s = raw.trim().toLowerCase().replace(/^(?:i\s+)?(?:had|ate|drank|log|add|took)\s+/, '').replace(/^\+\s*/, '').trim()
  if (!s) return null
  let m

  // day state
  if (/^(?:close|closed|done with)\s+(?:the\s+)?day$|^day\s+(?:closed|done)$/.test(s)) return [{ name: 'mark_day', args: { state: 'closed' } }]
  if (/^(?:not logged|didn'?t log|no log(?:ging)?|skip(?:ped)? logging)(?:\s+today)?$/.test(s)) return [{ name: 'mark_day', args: { state: 'not_logged' } }]
  if (/^(?:re-?open|open)\s+(?:the\s+)?day$/.test(s)) return [{ name: 'mark_day', args: { state: 'open' } }]

  // weight
  if ((m = s.match(/^(?:weight|weighed|weigh|wt|bw)\s*(?:is|was|:)?\s*(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|kgs)?$/)) ||
      (m = s.match(/^(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|kgs)$/))) {
    return [{ name: 'log_weight', args: { kg: num(m[1]) } }]
  }

  // water
  const water = findTracker(doc, 'water')
  const unitMl = (n, u) => (u.startsWith('l') ? n * 1000 : u.startsWith('glass') ? n * 250 : u.startsWith('bottle') ? n * 500 : n)
  if ((m = s.match(new RegExp(`^(?:water\\s+)?${NUM}\\s*(ml|l|litres?|liters?|glass(?:es)?|bottles?)\\s*(?:of\\s+)?(water)?$`))) && (m[3] || /^water/.test(s) || /ml|l/.test(m[2]))) {
    return [{ name: 'log_tracker', args: { tracker: 'Water', amount: unitMl(num(m[1]), m[2]) } }]
  }
  if ((m = s.match(new RegExp(`^${NUM}\\s+(?:glass(?:es)?\\s+of\\s+)?water$`)))) {
    return [{ name: 'log_tracker', args: { tracker: 'Water', amount: num(m[1]) * 250 } }]
  }
  if (/^(?:a\s+glass\s+of\s+)?water$/.test(s)) return [{ name: 'log_tracker', args: { tracker: 'Water', amount: water?.step || 250 } }]

  // sleep
  if ((m = s.match(/^(?:slept|sleep|bed)\s*(?:from\s+|at\s+)?(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)\s*(?:-|–|to|till|until|→|and woke(?: up)?(?: at)?)\s*(\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)?)$/))) {
    const bed = parseClock(m[1]), wake = parseClock(m[2])
    if (bed && wake) return [{ name: 'log_sleep', args: { bed, wake } }]
  }

  // workout
  const wType = s.match(/\b(legs?|push|pull|upper(?: body)?|lower(?: body)?|chest|back|shoulders?|arms?|cardio|full body|run|yoga)\b/)
  if (/^(?:skipped|skip|missed|no)\s+(?:the\s+)?(?:gym|workout|training)(?:\s+today)?$|^(?:gym|workout|training)\s+(?:skipped|missed)$/.test(s)) {
    return [{ name: 'log_workout', args: { status: 'skipped' } }]
  }
  if ((m = s.match(/^(?:(?:gym|workout|training)\s+(done|partial|half)|(?:did|done|finished)\s+(?:the\s+)?(?:gym|workout|training)|(?:did|done|finished)?\s*(?:legs?|push|pull|upper|lower|chest|back|cardio)(?:\s+day)?(?:\s+(done|partial))?|(?:legs?|push|pull|upper|lower|chest|back|cardio)\s+(?:day\s+)?(?:workout\s+)?(done|partial))$/))) {
    const status = /partial|half/.test(s) ? 'partial' : 'done'
    const args = { status }
    if (wType) args.type = wType[1].replace(/^leg$/, 'legs')
    const mins = s.match(/(\d{1,3})\s*min/)
    if (mins) args.minutes = Number(mins[1])
    return [{ name: 'log_workout', args }]
  }

  // supplements by item name ("b12", "probiotic", "took vitamin d")
  const supp = supplementItem(doc, s)
  if (supp) return [{ name: 'log_tracker', args: supp }]

  // "<n> <variant?> <tracker>" or "<tracker> <n> <unit?>"
  m = s.match(new RegExp(`^${NUM}?\\s*(?:x\\s+)?([a-z][a-z0-9 '\\-]*?)\\s*(mg|ml|min|mins|minutes)?$`))
  if (m) {
    const n = num(m[1])
    const found = trackerByWords(doc, m[2].trim())
    if (found && !['food', 'sleep', 'workout'].includes(found.t.kind)) {
      const args = { tracker: found.t.name }
      if (n != null) args.amount = n
      if (found.variant) {
        const v = found.variant.trim()
        const known = (found.t.variants || []).some(x => normName(x.name) === normName(v) || x.id === normName(v)) ||
          (found.t.presets || []).some(p => normName(p.name) === normName(v))
        if (!known) return null
        args.variant = v
      }
      if (found.t.kind === 'check' && found.t.items.length && !args.variant) return null
      return [{ name: 'log_tracker', args }]
    }
  }
  m = s.match(new RegExp(`^([a-z][a-z ]*?)\\s+${NUM}\\s*(mg|ml|min|mins|minutes|g)?$`))
  if (m) {
    const t = findTracker(doc, m[1])
    if (t && ['count', 'amount', 'duration'].includes(t.kind)) return [{ name: 'log_tracker', args: { tracker: t.name, amount: num(m[2]) } }]
  }

  // food: remembered first, then the database (exact names/aliases only)
  m = s.match(new RegExp(`^${NUM}?\\s*(?:x\\s+)?(.+?)$`))
  if (m) {
    const qty = num(m[1]) ?? 1
    const name = m[2].trim()
    const hit = findMemory(doc, name, 65) || lookupDb(name, 95)
    if (hit && coreName(name).length >= 2) return [{ name: 'log_food', args: { items: [{ name: hit.name, qty }] } }]
  }
  return null
}

/**
 * Parse a whole message. Returns { actions, reply } when every part is understood, else null.
 * Splits on commas, "and", "&", "+" between items. "yesterday" anywhere logs to yesterday.
 */
export function parseQuick(text, doc, ctx) {
  if (!text || text.length > 160) return null
  let s = String(text).trim().replace(/[.!?]+$/, '')
  let date = null
  if (/\byesterday\b/i.test(s)) { date = addDays(ctx.today, -1); s = s.replace(/\s*\byesterday\b\s*/ig, ' ').trim() }
  s = s.replace(/\s*\btoday\b\s*/ig, ' ').trim()
  if (!s) return null
  const parts = s.split(/\s*(?:,(?!\d)|;|\band\b|&|\s\+\s)\s*/i).filter(Boolean)
  const actions = []
  for (const p of parts) {
    const a = parsePart(doc, p, ctx)
    if (!a) return null
    actions.push(...a)
  }
  // merge several foods into one log_food
  const foods = actions.filter(a => a.name === 'log_food')
  const merged = actions.filter(a => a.name !== 'log_food')
  if (foods.length) merged.unshift({ name: 'log_food', args: { items: foods.flatMap(f => f.args.items) } })
  if (date) for (const a of merged) if (a.name !== 'remember_food') a.args.date = date
  return { actions: merged, reply: 'Quick command' }
}
