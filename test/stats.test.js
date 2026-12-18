import { describe, it, expect } from 'vitest'
import { series, summary, streaks, todayNotes, monthCells, rolling, resolveMetric, dayScore } from '../src/lib/stats.js'
import { applyActions } from '../src/lib/actions.js'
import { addDays } from '../src/lib/dates.js'
import { sampleDoc, ctx, TODAY } from './helpers.js'

function fillWeek() {
  let doc = sampleDoc()
  for (let i = 0; i < 7; i++) {
    const date = addDays(TODAY, -i)
    doc = applyActions(doc, [
      { name: 'log_food', args: { items: [{ name: 'roti', qty: 3 }, { name: 'dal' }, { name: 'whey protein', qty: i % 2 ? 1 : 2 }], date, time: '20:00' } },
      { name: 'log_tracker', args: { tracker: 'cigarettes', amount: 2 + (i % 3), date } },
      { name: 'log_weight', args: { kg: 75 - i * 0.1, date } },
      { name: 'log_workout', args: { status: i % 2 ? 'skipped' : 'done', date } }
    ], ctx()).doc
  }
  return doc
}

describe('stats', () => {
  it('series per macro and tracker', () => {
    const doc = fillWeek()
    const p = series(doc, 'protein', 7, TODAY)
    expect(p).toHaveLength(7)
    expect(p[6].value).toBeGreaterThan(50)
    expect(p[6].target).toBeGreaterThan(100)
    const c = series(doc, 'cigs', 14, TODAY)
    expect(c[0].value).toBe(null)
    expect(c[13].value).toBe(2)
    expect(c[13].parts.regular).toBe(2)
    expect(resolveMetric(doc, 'calories').key).toBe('kcal')
    expect(rolling(series(doc, 'weight', 7, TODAY))[6].value).toBeCloseTo(74.7, 1)
  })
  it('summary lines, streaks, best/worst days', () => {
    const doc = fillWeek()
    const s = summary(doc, 7, TODAY)
    expect(s.loggedDays).toBe(7)
    expect(s.lines[0]).toBe('Logged 7 of 7 days.')
    expect(s.lines.some(l => /Workouts: 4 done, 3 skipped/.test(l))).toBe(true)
    expect(s.best.score).toBeGreaterThanOrEqual(s.worst.score)
    expect(streaks(doc, TODAY).logging).toBe(7)
    expect(dayScore(doc, TODAY)).toBeGreaterThan(0)
  })
  it('today notes and the month heat-map', () => {
    const doc = fillWeek()
    expect(todayNotes(doc, TODAY, TODAY).length).toBeGreaterThan(0)
    expect(todayNotes(sampleDoc(), TODAY, TODAY)[0].text).toMatch(/Nothing logged yet/)
    const cells = monthCells(doc, '2026-12-01', TODAY)
    expect(cells).toHaveLength(31)
    expect(cells[17].state).toBe('logged')
    expect(cells[30].state).toBe('future')
  })
})
