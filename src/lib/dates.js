// Dates in Fuel are plain ISO strings (YYYY-MM-DD) in the phone's local time. A "day" starts at
// the user's chosen hour (default 4 am), so a cup of tea at 1:30 am belongs to the evening before.
import { isoDate } from './oss-ai-core.js'

export { isoDate }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const isIso = s => typeof s === 'string' && DATE_RE.test(s)

/** Local Date at noon for an ISO day (noon avoids DST edges). */
export function parseIso(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0)
}

export function addDays(iso, n) {
  const d = parseIso(iso)
  d.setDate(d.getDate() + n)
  return isoDate(d)
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseIso(b) - parseIso(a)) / 86400000)
}

/** The tracking day for a moment, given the hour the day starts at (0-12). */
export function dayOf(now = new Date(), startHour = 4) {
  const d = new Date(now.getTime())
  if (d.getHours() < (startHour || 0)) d.setDate(d.getDate() - 1)
  return isoDate(d)
}

export function hhmm(now = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${p(now.getHours())}:${p(now.getMinutes())}`
}

/** Minutes since the start of the tracking day, so 01:30 sorts after 23:00 when the day starts at 4. */
export function timeKey(t, startHour = 4) {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return 9999
  const [h, m] = t.split(':').map(Number)
  return ((h - (startHour || 0) + 24) % 24) * 60 + m
}

/** List of ISO days ending at `end`, `n` long, oldest first. */
export function lastDays(end, n) {
  const out = []
  for (let i = n - 1; i >= 0; i--) out.push(addDays(end, -i))
  return out
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WDL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export const weekday = iso => parseIso(iso).getDay()
export const shortDate = iso => { const d = parseIso(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}` }
export const monthName = iso => { const d = parseIso(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}` }
export const weekdayShort = iso => WD[weekday(iso)]
export const weekdayLong = iso => WDL[weekday(iso)]

/** "Today", "Yesterday", "Tomorrow" or "Mon 15 Dec". */
export function friendlyDay(iso, today) {
  const diff = daysBetween(today, iso)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return `${weekdayShort(iso)} ${shortDate(iso)}`
}

/** Sleep hours between two HH:MM times (crossing midnight). */
export function sleepHours(bed, wake) {
  const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  let d = toMin(wake) - toMin(bed)
  if (d <= 0) d += 24 * 60
  return Math.round(d / 6) / 10
}
