import { describe, it, expect } from 'vitest'
import { parseQuick, parseClock } from '../src/lib/quick.js'
import { rememberFood } from '../src/lib/foods.js'
import { sampleDoc, TODAY, NOW } from './helpers.js'

const q = (text, doc = sampleDoc()) => parseQuick(text, doc, { today: TODAY, now: NOW })
const one = (text, doc) => { const r = q(text, doc); return r && r.actions.length === 1 ? r.actions[0] : r }

describe('quick commands', () => {
  it('foods from the database and memory', () => {
    expect(one('tea')).toEqual({ name: 'log_food', args: { items: [{ name: 'Tea with milk & sugar', qty: 1 }] } })
    expect(one('2 rotis and dal')).toEqual({ name: 'log_food', args: { items: [{ name: 'Roti', qty: 2 }, { name: 'Dal', qty: 1 }] } })
    expect(one('had a banana')).toEqual({ name: 'log_food', args: { items: [{ name: 'Banana', qty: 1 }] } })
    const d = sampleDoc()
    rememberFood(d, { name: 'Whey shake', kcal: 280, protein: 33 })
    expect(one('my usual shake', d).args.items[0].name).toBe('Whey shake')
    expect(one('apple').args.items[0]).toEqual({ name: 'Apple', qty: 1 })
  })
  it('cigarettes with variants', () => {
    expect(one('2 cigarettes')).toEqual({ name: 'log_tracker', args: { tracker: 'Cigarettes', amount: 2 } })
    expect(one('+1 small cigarette')).toEqual({ name: 'log_tracker', args: { tracker: 'Cigarettes', amount: 1, variant: 'small' } })
    expect(one('cig')).toEqual({ name: 'log_tracker', args: { tracker: 'Cigarettes' } })
    expect(one('1 menthol cig')).toBe(null) // unknown variant: let the AI (or the user) decide
  })
  it('water in ml, litres and glasses', () => {
    expect(one('water 500 ml')).toEqual({ name: 'log_tracker', args: { tracker: 'Water', amount: 500 } })
    expect(one('500ml')).toEqual({ name: 'log_tracker', args: { tracker: 'Water', amount: 500 } })
    expect(one('1.5 l water').args.amount).toBe(1500)
    expect(one('2 glasses of water').args.amount).toBe(500)
    expect(one('water').args.amount).toBe(250)
  })
  it('weight, sleep, workout, day state', () => {
    expect(one('weight 74.6')).toEqual({ name: 'log_weight', args: { kg: 74.6 } })
    expect(one('74,6 kg')).toEqual({ name: 'log_weight', args: { kg: 74.6 } })
    expect(one('slept 1:30 to 9')).toEqual({ name: 'log_sleep', args: { bed: '01:30', wake: '09:00' } })
    expect(one('sleep 11pm - 7am')).toEqual({ name: 'log_sleep', args: { bed: '23:00', wake: '07:00' } })
    expect(one('gym done')).toEqual({ name: 'log_workout', args: { status: 'done' } })
    expect(one('did legs')).toEqual({ name: 'log_workout', args: { status: 'done', type: 'legs' } })
    expect(one('skipped gym')).toEqual({ name: 'log_workout', args: { status: 'skipped' } })
    expect(one('close day')).toEqual({ name: 'mark_day', args: { state: 'closed' } })
    expect(one('not logged')).toEqual({ name: 'mark_day', args: { state: 'not_logged' } })
  })
  it('caffeine, supplements and custom trackers', () => {
    expect(one('caffeine 80 mg')).toEqual({ name: 'log_tracker', args: { tracker: 'Caffeine', amount: 80 } })
    expect(one('b12')).toEqual({ name: 'log_tracker', args: { tracker: 'Supplements', variant: 'B12' } })
    expect(one('took probiotic')).toEqual({ name: 'log_tracker', args: { tracker: 'Supplements', variant: 'Probiotic' } })
    const d = sampleDoc()
    d.trackers.push({ id: 'pushups', name: 'Pushups', kind: 'count', unit: '', variants: [], presets: [], items: [], aliases: [], periods: [{ start: TODAY, end: null }] })
    expect(one('20 pushups', d)).toEqual({ name: 'log_tracker', args: { tracker: 'Pushups', amount: 20 } })
    expect(one('pushups 15', d)).toEqual({ name: 'log_tracker', args: { tracker: 'Pushups', amount: 15 } })
  })
  it('mixes several things and "yesterday"', () => {
    const r = q('tea, 2 cigarettes and water 500 ml yesterday')
    expect(r.actions).toEqual([
      { name: 'log_food', args: { items: [{ name: 'Tea with milk & sugar', qty: 1 }], date: '2026-12-17' } },
      { name: 'log_tracker', args: { tracker: 'Cigarettes', amount: 2, date: '2026-12-17' } },
      { name: 'log_tracker', args: { tracker: 'Water', amount: 500, date: '2026-12-17' } }
    ])
  })
  it('leaves anything it does not fully understand to the AI', () => {
    expect(q('how was my week?')).toBe(null)
    expect(q('start tracking steps from today')).toBe(null)
    expect(q('tea and something weird')).toBe(null)
    expect(q('')).toBe(null)
  })
  it('parses clock times', () => {
    expect(parseClock('9')).toBe('09:00')
    expect(parseClock('12am')).toBe('00:00')
    expect(parseClock('1.30')).toBe('01:30')
    expect(parseClock('25:00')).toBe(null)
  })
})
