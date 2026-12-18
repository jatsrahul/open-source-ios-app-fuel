import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { applyActions, previewActions } from '../src/lib/actions.js'
import { TOOLS } from '../src/lib/tools-def.js'
import { validateAction, toolsForExport, describe as say, buildSystemPrompt } from '../src/lib/oss-ai-core.js'
import { findTracker, dayValue, activeOn, dayEnsure } from '../src/lib/model.js'
import { sampleDoc, ctx, TODAY } from './helpers.js'

const run = (doc, name, args, extra) => {
  const v = validateAction({ name, args }, TOOLS)
  if (!v.ok) throw new Error(v.error)
  return applyActions(doc, [v.action], ctx(extra))
}

describe('tool definitions', () => {
  it('every tool has a short description, params and say()', () => {
    for (const t of TOOLS) {
      expect(t.description.length, t.name).toBeLessThanOrEqual(90)
      expect(typeof t.say).toBe('function')
      expect(t.params).toBeTypeOf('object')
    }
    expect(TOOLS.map(t => t.name)).toEqual(['log_food', 'log_tracker', 'start_tracker', 'stop_tracker', 'edit_entry', 'delete_entry',
      'remember_food', 'log_weight', 'log_sleep', 'log_workout', 'mark_day', 'set_goal', 'show_chart', 'show_summary'])
  })
  it('oss/tools.json is up to date (run npm run tools)', () => {
    const file = JSON.parse(readFileSync(new URL('../oss/tools.json', import.meta.url), 'utf8'))
    expect(file).toEqual(JSON.parse(JSON.stringify(toolsForExport(TOOLS))))
  })
  it('the system text stays small for the 270M model', () => {
    const s = buildSystemPrompt({ app: 'Fuel', tools: TOOLS, today: new Date(2026, 11, 18), memory: 'Tea (1 cup) 90kcal 2.5p', context: 'Today 18 Dec' })
    expect(s.length).toBeLessThan(2600)
  })
  it('say() gives plain language', () => {
    expect(say({ name: 'log_food', args: { items: [{ name: 'Roti', qty: 2 }, { name: 'Dal', qty: 1 }], slot: 'Dinner' } }, TOOLS)).toBe('Log 2 × Roti, Dal (Dinner)')
    expect(say({ name: 'stop_tracker', args: { name: 'Caffeine' } }, TOOLS)).toBe('Stop tracking Caffeine from today (history is kept)')
    expect(say({ name: 'mark_day', args: { state: 'not_logged', date: '2026-12-17' } }, TOOLS)).toBe('Mark 17 Dec as not logged')
  })
})

describe('handlers', () => {
  it('log_food logs, fills macros, learns, and links caffeine', () => {
    const d = sampleDoc()
    const { doc, results } = run(d, 'log_food', { items: [{ name: 'tea', qty: 1 }, { name: 'roti', qty: 2 }], slot: 'Evening' })
    const day = doc.days[TODAY]
    expect(day.food.map(f => f.name)).toEqual(['Tea with milk & sugar', 'Roti'])
    expect(day.food[1].kcal).toBe(220)
    expect(day.food[0].at).toBe('20:30')
    expect(doc.foods['tea milk and sugar'].count).toBe(1)
    expect(dayValue(doc, findTracker(doc, 'caffeine'), TODAY)).toBe(40)
    expect(results[0].summary).toMatch(/Logged Tea with milk & sugar, 2 × Roti today · 310 kcal/)
    expect(d.days[TODAY]).toBeUndefined() // original untouched (undo keeps it)
  })
  it('log_food marks unknown foods as estimates and trusts numbers the user typed', () => {
    const d = sampleDoc()
    const r1 = run(d, 'log_food', { items: [{ name: 'Mystery bar' }] })
    expect(r1.doc.days[TODAY].food[0]).toMatchObject({ estimate: true, kcal: null })
    expect(r1.results[0].warn).toMatch(/estimate/)
    const r2 = run(d, 'log_food', { items: [{ name: 'roti', qty: 1, kcal: 150, protein: 4 }] }, { userText: 'roti 150 kcal' })
    expect(r2.doc.days[TODAY].food[0]).toMatchObject({ kcal: 150, source: 'typed' })
  })
  it('log_food rejects empty items', () => {
    const r = run(sampleDoc(), 'log_food', { items: [] })
    expect(r.results[0].ok).toBe(false)
    expect(r.changed).toBe(false)
  })
  it('log_tracker handles counts, variants, presets, checks and notes', () => {
    let { doc } = run(sampleDoc(), 'log_tracker', { tracker: 'cigs', amount: 2 })
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'Cigarettes', amount: 1, variant: 'small', note: 'after lunch' }))
    const c = findTracker(doc, 'cigarettes')
    expect(dayValue(doc, c, TODAY)).toBe(3)
    expect(dayValue(doc, c, TODAY, 'small')).toBe(1)
    expect(dayValue(doc, c, TODAY, 'regular')).toBe(2)
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'caffeine', variant: 'coffee' }))
    expect(dayValue(doc, findTracker(doc, 'caffeine'), TODAY)).toBe(95)
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'water' }))
    expect(dayValue(doc, findTracker(doc, 'water'), TODAY)).toBe(250)
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'supplements', variant: 'b12' }))
    const again = run(doc, 'log_tracker', { tracker: 'supplements', variant: 'B12' })
    expect(again.results[0].summary).toMatch(/already ticked/)
    expect(dayValue(doc, findTracker(doc, 'supplements'), TODAY)).toBe(1)
    const noItem = run(doc, 'log_tracker', { tracker: 'supplements' })
    expect(noItem.results[0].ok).toBe(false)
  })
  it('log_tracker starts a built-in template on first use but refuses unknown trackers', () => {
    const d = sampleDoc()
    d.trackers = d.trackers.filter(t => t.id !== 'cigarettes')
    const r = run(d, 'log_tracker', { tracker: 'cigarettes', amount: 1 })
    expect(r.results[0].summary).toMatch(/^Started tracking Cigarettes/)
    expect(activeOn(findTracker(r.doc, 'cigarettes'), '2026-12-17')).toBe(false)
    const bad = run(d, 'log_tracker', { tracker: 'unicorns', amount: 1 })
    expect(bad.results[0].ok).toBe(false)
    expect(bad.results[0].error).toMatch(/start tracking unicorns/)
  })
  it('start_tracker / stop_tracker keep the past', () => {
    let { doc, results } = run(sampleDoc(), 'start_tracker', { name: 'Steps', kind: 'amount', unit: 'steps', goal: 8000 })
    expect(results[0].summary).toMatch(/Tracking Steps from today/)
    const t = findTracker(doc, 'steps')
    expect(t.goal).toBe(8000)
    expect(activeOn(t, '2026-12-17')).toBe(false)
    ;({ doc, results } = run(doc, 'stop_tracker', { name: 'caffeine', from: '2026-12-10' }))
    expect(findTracker(doc, 'caffeine').periods[0].end).toBe('2026-12-09')
    expect(results[0].summary).toMatch(/history and charts are kept/)
    expect(run(doc, 'stop_tracker', { name: 'food' }).results[0].ok).toBe(false)
  })
  it('edit_entry changes the last entry and teaches food memory', () => {
    let { doc } = run(sampleDoc(), 'log_food', { items: [{ name: 'Mystery bar' }] })
    ;({ doc } = run(doc, 'edit_entry', { target: 'mystery bar', kcal: 210, protein: 20 }))
    expect(doc.days[TODAY].food[0]).toMatchObject({ kcal: 210, protein: 20, estimate: false })
    expect(doc.foods['mystery bar'].kcal).toBe(210)
    ;({ doc } = run(doc, 'log_food', { items: [{ name: 'roti', qty: 2 }] }))
    ;({ doc } = run(doc, 'edit_entry', { target: 'roti', qty: 3 }))
    expect(doc.days[TODAY].food.find(f => f.name === 'Roti').kcal).toBe(330)
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'water', amount: 500 }))
    ;({ doc } = run(doc, 'edit_entry', { target: 'water', amount: 750 }))
    expect(dayValue(doc, findTracker(doc, 'water'), TODAY)).toBe(750)
    expect(run(doc, 'edit_entry', { target: 'pizza' }).results[0].ok).toBe(false)
  })
  it('delete_entry removes the last or all, including linked caffeine', () => {
    let { doc } = run(sampleDoc(), 'log_food', { items: [{ name: 'tea' }] })
    ;({ doc } = run(doc, 'log_food', { items: [{ name: 'tea' }] }))
    ;({ doc } = run(doc, 'delete_entry', { target: 'tea' }))
    expect(doc.days[TODAY].food).toHaveLength(1)
    expect(dayValue(doc, findTracker(doc, 'caffeine'), TODAY)).toBe(40)
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'cigs', amount: 1 }))
    ;({ doc } = run(doc, 'log_tracker', { tracker: 'cigs', amount: 1 }))
    ;({ doc } = run(doc, 'delete_entry', { target: 'cigarettes', all: true }))
    expect(dayValue(doc, findTracker(doc, 'cigarettes'), TODAY)).toBe(null)
  })
  it('remember_food pins a food that later logs resolve to', () => {
    let { doc } = run(sampleDoc(), 'remember_food', { name: 'Shake', aliases: ['my shake'], serving: '1 scoop + milk', kcal: 280, protein: 33 })
    ;({ doc } = run(doc, 'log_food', { items: [{ name: 'my usual shake' }] }))
    expect(doc.days[TODAY].food[0]).toMatchObject({ name: 'Shake', kcal: 280, protein: 33, source: 'memory' })
  })
  it('log_weight / log_sleep / log_workout replace that day’s value', () => {
    let { doc } = run(sampleDoc(), 'log_weight', { kg: 74.6 })
    ;({ doc } = run(doc, 'log_weight', { kg: 74.4 }))
    expect(dayValue(doc, findTracker(doc, 'weight'), TODAY)).toBe(74.4)
    expect(doc.days[TODAY].entries.filter(e => e.t === 'weight')).toHaveLength(1)
    ;({ doc } = run(doc, 'log_sleep', { bed: '01:30', wake: '09:00' }))
    expect(dayValue(doc, findTracker(doc, 'sleep'), TODAY)).toBe(7.5)
    ;({ doc } = run(doc, 'log_workout', { status: 'done', type: 'Legs', minutes: 60, date: '2026-12-17' }))
    expect(dayValue(doc, findTracker(doc, 'workout'), '2026-12-17')).toBe(1)
    expect(() => run(sampleDoc(), 'log_weight', { kg: 5 })).toThrow(/out of range/)
  })
  it('mark_day and set_goal', () => {
    let { doc } = run(sampleDoc(), 'mark_day', { state: 'not_logged', date: '2026-12-17' })
    expect(doc.days['2026-12-17'].state).toBe('not_logged')
    ;({ doc } = run(doc, 'set_goal', { target: 'protein', value: 140 }))
    expect(doc.goals.protein).toBe(140)
    ;({ doc } = run(doc, 'set_goal', { target: 'calories', value: 2200 }))
    expect(doc.goals.kcal).toBe(2200)
    ;({ doc } = run(doc, 'set_goal', { target: 'water', value: 3000 }))
    expect(findTracker(doc, 'water').goal).toBe(3000)
  })
  it('show_chart / show_summary return cards and change nothing', () => {
    const d = sampleDoc()
    const r = run(d, 'show_chart', { metric: 'protein', days: 30 })
    expect(r.results[0].card).toEqual({ type: 'chart', metric: 'protein', days: 30 })
    expect(r.changed).toBe(false)
    expect(r.doc).toBe(d)
    expect(run(d, 'show_summary', { days: 7 }).results[0].card.type).toBe('summary')
    expect(run(d, 'show_chart', { metric: 'unicorns' }).results[0].ok).toBe(false)
  })
  it('previewActions is a dry run with readable lines', () => {
    const d = sampleDoc()
    const p = previewActions(d, [{ name: 'log_tracker', args: { tracker: 'water', amount: 500 } }, { name: 'log_tracker', args: { tracker: 'nope' } }], ctx())
    expect(p[0].text).toBe('Add 500 to water')
    expect(p[0].preview).toBe('Today: 500 ml in total (goal 2500)')
    expect(p[1].error).toMatch(/no “nope” tracker/)
    expect(d.days[TODAY]).toBeUndefined()
  })
  it('logging to a day before a tracker started opens it from that day only', () => {
    const d = sampleDoc('2026-12-10')
    dayEnsure(d, '2026-12-05')
    const { doc } = run(d, 'log_tracker', { tracker: 'water', amount: 250, date: '2026-12-05' })
    expect(findTracker(doc, 'water').periods[0].start).toBe('2026-12-05')
  })
})
