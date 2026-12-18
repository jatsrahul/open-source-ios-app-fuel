import { describe, it, expect } from 'vitest'
import {
  emptyDoc, migrate, isNewer, SCHEMA, normName, findTracker, startTracker, stopTracker, activeOn, dayValue,
  dayEnsure, foodTotals, trackerFromTemplate, clone
} from '../src/lib/model.js'
import { dayOf, timeKey, sleepHours, addDays, friendlyDay } from '../src/lib/dates.js'
import { sampleDoc, TODAY } from './helpers.js'

describe('dates', () => {
  it('puts times before the day-start hour on the previous day', () => {
    expect(dayOf(new Date(2026, 11, 19, 1, 30), 4)).toBe('2026-12-18')
    expect(dayOf(new Date(2026, 11, 19, 4, 0), 4)).toBe('2026-12-19')
    expect(dayOf(new Date(2026, 11, 19, 1, 30), 0)).toBe('2026-12-19')
  })
  it('sorts times within a tracking day', () => {
    expect(timeKey('01:30', 4)).toBeGreaterThan(timeKey('23:00', 4))
    expect(sleepHours('01:30', '09:00')).toBe(7.5)
    expect(sleepHours('22:00', '06:00')).toBe(8)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(friendlyDay('2026-12-17', TODAY)).toBe('Yesterday')
  })
})

describe('document', () => {
  it('starts with a food tracker and default profile', () => {
    const d = emptyDoc(TODAY)
    expect(d.schema).toBe(SCHEMA)
    expect(d.trackers.map(t => t.id)).toEqual(['food'])
    expect(d.profile.dayStartHour).toBe(4)
  })
  it('normalises names', () => {
    expect(normName('Rotis!')).toBe('roti')
    expect(normName('  Tea   with milk & sugar ')).toBe('tea with milk and sugar')
    expect(normName('glass')).toBe('glass')
  })
  it('finds trackers by name, alias and plural', () => {
    const d = sampleDoc()
    expect(findTracker(d, 'cigs').id).toBe('cigarettes')
    expect(findTracker(d, 'Cigarette').id).toBe('cigarettes')
    expect(findTracker(d, 'gym').id).toBe('workout')
    expect(findTracker(d, 'nope')).toBe(null)
  })
})

describe('migration', () => {
  it('repairs a damaged or partial document without losing days', () => {
    const raw = {
      schema: 1,
      profile: { age: 40 },
      trackers: [{ id: 'water', name: 'Water', kind: 'amount', unit: 'ml', startDate: '2026-11-01' }, { id: 'water', name: 'dup' }, null],
      days: { '2026-12-01': { entries: [{ t: 'water', amount: 250 }, { bad: true }], food: [{ name: 'Tea', kcal: 90 }, {}] }, 'not-a-date': {} }
    }
    const d = migrate(raw, TODAY)
    expect(d.profile.age).toBe(40)
    expect(d.profile.dayStartHour).toBe(4)
    expect(d.trackers.map(t => t.id)).toEqual(['food', 'water'])
    expect(d.trackers[1].periods).toEqual([{ start: '2026-11-01', end: null }])
    expect(d.days['2026-12-01'].entries).toHaveLength(1)
    expect(d.days['2026-12-01'].food).toHaveLength(1)
    expect(d.days['2026-12-01'].state).toBe('open')
    expect(d.days['not-a-date']).toBeUndefined()
    expect(raw.trackers).toHaveLength(3) // input untouched
  })
  it('returns a fresh document for garbage and leaves newer files alone', () => {
    expect(migrate(null, TODAY).schema).toBe(SCHEMA)
    expect(migrate('x', TODAY).trackers).toHaveLength(1)
    const future = { schema: SCHEMA + 1, days: {}, trackers: [], something: 1 }
    expect(isNewer(future)).toBe(true)
    expect(migrate(future, TODAY)).toBe(future)
  })
  it('is idempotent', () => {
    const d = sampleDoc()
    dayEnsure(d, TODAY).food.push({ id: 'a', name: 'Tea', kcal: 90, protein: 2.5 })
    expect(migrate(migrate(d, TODAY), TODAY)).toEqual(migrate(d, TODAY))
  })
})

describe('tracker start/stop never rewrites the past', () => {
  it('starting a tracker today leaves earlier days without it', () => {
    const d = sampleDoc()
    const before = clone(d.days)
    const t = startTracker(d, { name: 'Steps', kind: 'count' }, TODAY)
    expect(activeOn(t, TODAY)).toBe(true)
    expect(activeOn(t, '2026-12-17')).toBe(false)
    expect(d.days).toEqual(before)
  })
  it('stopping keeps history and charts; restarting adds a new period', () => {
    const d = sampleDoc()
    const t = findTracker(d, 'cigarettes')
    dayEnsure(d, '2026-12-10').entries.push({ id: 'x', t: 'cigarettes', amount: 3, variant: 'regular' })
    stopTracker(d, 'cigarettes', '2026-12-15')
    expect(t.periods).toEqual([{ start: '2026-12-01', end: '2026-12-14' }])
    expect(activeOn(t, '2026-12-14')).toBe(true)
    expect(activeOn(t, '2026-12-15')).toBe(false)
    expect(dayValue(d, t, '2026-12-10')).toBe(3)
    startTracker(d, { name: 'Cigarettes' }, TODAY)
    expect(t.periods).toEqual([{ start: '2026-12-01', end: '2026-12-14' }, { start: TODAY, end: null }])
    expect(activeOn(t, '2026-12-16')).toBe(false)
  })
  it('stopping on a day that already has entries keeps that day', () => {
    const d = sampleDoc()
    dayEnsure(d, TODAY).entries.push({ id: 'y', t: 'caffeine', amount: 40 })
    stopTracker(d, 'caffeine', TODAY)
    expect(findTracker(d, 'caffeine').periods[0].end).toBe(TODAY)
  })
  it('restarting the day after stopping simply continues', () => {
    const d = sampleDoc()
    stopTracker(d, 'water', '2026-12-17')
    startTracker(d, { name: 'water' }, '2026-12-17')
    expect(findTracker(d, 'water').periods).toEqual([{ start: '2026-12-01', end: null }])
  })
  it('a new custom tracker keeps its variants and goal', () => {
    const d = sampleDoc()
    const t = startTracker(d, { name: 'Pushups', kind: 'count', goal: 50, variants: ['Knee', 'Full'] }, TODAY)
    expect(t.goal).toBe(50)
    expect(t.variants.map(v => v.id)).toEqual(['knee', 'full'])
  })
})

describe('day values', () => {
  it('aggregates by kind', () => {
    const d = sampleDoc()
    const day = dayEnsure(d, TODAY)
    day.entries.push(
      { id: '1', t: 'water', amount: 250 }, { id: '2', t: 'water', amount: 500 },
      { id: '3', t: 'weight', amount: 75.2 }, { id: '4', t: 'weight', amount: 74.8 },
      { id: '5', t: 'cigarettes', amount: 2, variant: 'regular' }, { id: '6', t: 'cigarettes', amount: 1, variant: 'small' },
      { id: '7', t: 'sleep', hours: 7.5 }, { id: '8', t: 'workout', status: 'partial' },
      { id: '9', t: 'supplements', item: 'B12' }, { id: '10', t: 'supplements', item: 'Probiotic' }
    )
    day.food.push({ name: 'Roti', kcal: 110, protein: 3.5 }, { name: 'Dal', kcal: 150, protein: 8 })
    const v = id => dayValue(d, findTracker(d, id), TODAY)
    expect(v('water')).toBe(750)
    expect(v('weight')).toBe(74.8)
    expect(v('cigarettes')).toBe(3)
    expect(dayValue(d, findTracker(d, 'cigarettes'), TODAY, 'small')).toBe(1)
    expect(v('sleep')).toBe(7.5)
    expect(v('workout')).toBe(0.5)
    expect(v('supplements')).toBe(2)
    expect(v('food')).toBe(260)
    expect(foodTotals(day).protein).toBe(11.5)
    expect(dayValue(d, findTracker(d, 'water'), '2026-12-02')).toBe(null)
  })
  it('template trackers carry their presets', () => {
    const t = trackerFromTemplate('caffeine', TODAY)
    expect(t.presets.find(p => p.name === 'Tea').amount).toBe(40)
    expect(t.goalDir).toBe('max')
  })
})
