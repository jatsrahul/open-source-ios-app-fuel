// Fuel's AI tools: name, short description and parameters (oss-ai-core format), plus `say(args)`,
// the plain-language line on the confirm card. Descriptions are kept short on purpose: the
// on-device 270M model reads all of them with every message. Handlers live in actions.js.
// `npm run tools` writes these (without `say`) to oss/tools.json for the training pipeline.
import { shortDate } from './dates.js'

export const SLOT_ENUM = ['Breakfast', 'Mid-morning', 'Lunch', 'Evening', 'Snack', 'Pre-workout', 'Post-workout', 'Dinner', 'Before bed']

const on = a => (a.date ? ` on ${shortDate(a.date)}` : '')
const from = a => (a.from ? `from ${shortDate(a.from)}` : 'from today')
const n = v => (Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10))
const itemText = i => {
  if (!i || typeof i !== 'object') return String(i)
  const q = Number.isFinite(i.qty) && i.qty !== 1 ? `${n(i.qty)} × ` : ''
  return `${q}${i.name}`
}

export const TOOLS = [
  {
    name: 'log_food',
    description: 'Log food or drink eaten. items: [{name, qty, kcal?, protein?, carbs?, fat?, fibre?}]',
    params: {
      items: { type: 'array', required: true },
      slot: { type: 'string', enum: SLOT_ENUM },
      date: { type: 'date' },
      time: { type: 'time' }
    },
    say: a => `Log ${(a.items || []).map(itemText).join(', ')}${a.slot ? ` (${a.slot})` : ''}${on(a)}`
  },
  {
    name: 'log_tracker',
    description: 'Add to a tracker, e.g. water ml, cigarettes, caffeine mg, a supplement',
    params: {
      tracker: { type: 'string', required: true },
      amount: { type: 'number', min: 0 },
      variant: { type: 'string' },
      note: { type: 'string' },
      date: { type: 'date' },
      time: { type: 'time' }
    },
    say: a => `Add ${a.amount != null ? n(a.amount) + ' ' : ''}${a.variant ? a.variant + ' ' : ''}to ${a.tracker}${a.note ? ` (“${a.note}”)` : ''}${on(a)}`
  },
  {
    name: 'start_tracker',
    description: 'Start tracking something new from a date',
    params: {
      name: { type: 'string', required: true },
      kind: { type: 'string', enum: ['count', 'amount', 'check', 'duration', 'note'] },
      unit: { type: 'string' },
      goal: { type: 'number', min: 0 },
      variants: { type: 'array' },
      from: { type: 'date' }
    },
    say: a => `Start tracking ${a.name}${a.unit ? ` (${a.unit})` : ''}${a.goal != null ? `, goal ${n(a.goal)}` : ''} ${from(a)}`
  },
  {
    name: 'stop_tracker',
    description: 'Stop tracking something; past days stay',
    params: { name: { type: 'string', required: true }, from: { type: 'date' } },
    say: a => `Stop tracking ${a.name} ${from(a)} (history is kept)`
  },
  {
    name: 'edit_entry',
    description: 'Change the last entry of a tracker or food on a day',
    params: {
      target: { type: 'string', required: true },
      date: { type: 'date' },
      amount: { type: 'number', min: 0 },
      qty: { type: 'number', min: 0 },
      kcal: { type: 'number', min: 0 },
      protein: { type: 'number', min: 0 },
      note: { type: 'string' },
      time: { type: 'time' }
    },
    say: a => {
      const ch = ['amount', 'qty', 'kcal', 'protein', 'note', 'time'].filter(k => a[k] != null).map(k => `${k} ${a[k]}`)
      return `Change ${a.target}${on(a)}${ch.length ? ': ' + ch.join(', ') : ''}`
    }
  },
  {
    name: 'delete_entry',
    description: 'Remove the last (or all) entries of a tracker or food on a day',
    params: { target: { type: 'string', required: true }, date: { type: 'date' }, all: { type: 'boolean' } },
    say: a => `Remove ${a.all ? 'all' : 'the last'} ${a.target}${on(a) || ' today'}`
  },
  {
    name: 'remember_food',
    description: 'Save a food with its nutrition per serving',
    params: {
      name: { type: 'string', required: true },
      aliases: { type: 'array' },
      serving: { type: 'string' },
      kcal: { type: 'number', required: true, min: 0 },
      protein: { type: 'number', min: 0 },
      carbs: { type: 'number', min: 0 },
      fat: { type: 'number', min: 0 },
      fibre: { type: 'number', min: 0 }
    },
    say: a => `Remember ${a.name}${a.serving ? ` (${a.serving})` : ''}: ${n(a.kcal)} kcal${a.protein != null ? `, ${n(a.protein)} g protein` : ''}`
  },
  {
    name: 'log_weight',
    description: 'Log body weight in kg',
    params: { kg: { type: 'number', required: true, min: 20, max: 400 }, date: { type: 'date' } },
    say: a => `Log weight ${n(a.kg)} kg${on(a)}`
  },
  {
    name: 'log_sleep',
    description: 'Log sleep with bed and wake times',
    params: { bed: { type: 'time', required: true }, wake: { type: 'time', required: true }, date: { type: 'date' } },
    say: a => `Log sleep ${a.bed} → ${a.wake}${on(a)}`
  },
  {
    name: 'log_workout',
    description: 'Log a workout as done, partial or skipped',
    params: {
      status: { type: 'string', required: true, enum: ['done', 'partial', 'skipped'] },
      type: { type: 'string' },
      minutes: { type: 'integer', min: 0, max: 600 },
      date: { type: 'date' }
    },
    say: a => `Workout ${a.status}${a.type ? ` — ${a.type}` : ''}${a.minutes ? `, ${a.minutes} min` : ''}${on(a)}`
  },
  {
    name: 'mark_day',
    description: 'Mark a day closed, not logged or open',
    params: { state: { type: 'string', required: true, enum: ['closed', 'not_logged', 'open'] }, date: { type: 'date' } },
    say: a => `Mark ${a.date ? shortDate(a.date) : 'today'} as ${a.state === 'not_logged' ? 'not logged' : a.state}`
  },
  {
    name: 'set_goal',
    description: 'Set a daily goal: kcal, protein, carbs, fat, fibre or a tracker',
    params: { target: { type: 'string', required: true }, value: { type: 'number', required: true, min: 0 } },
    say: a => `Set the daily ${a.target} goal to ${n(a.value)}`
  },
  {
    name: 'show_chart',
    description: 'Show a chart of a tracker or protein/kcal',
    params: { metric: { type: 'string', required: true }, days: { type: 'integer', enum: [7, 14, 30, 90] } },
    say: a => `Chart of ${a.metric}, last ${a.days || 14} days`
  },
  {
    name: 'show_summary',
    description: 'Summarise recent days',
    params: { days: { type: 'integer', min: 1, max: 90 } },
    say: a => `Summary of the last ${a.days || 7} days`
  }
]

export const READ_ONLY = new Set(['show_chart', 'show_summary'])
