import { describe, it, expect } from 'vitest'
import { chatTurn, aiStatus } from '../src/lib/chat.js'
import { applyActions, previewActions } from '../src/lib/actions.js'
import { sampleDoc, TODAY, NOW, ctx } from './helpers.js'

const on = { available: true, engine: 'gguf' }
const fakeAI = answers => {
  const calls = []
  return { calls, generate: async o => { calls.push(o); return { text: answers.shift() ?? '', engine: 'gguf', ms: 3 } } }
}

describe('chat flow', () => {
  it('a valid AI action becomes a confirm card, applies, and undoes', async () => {
    const ai = fakeAI(['{"reply":"Tracking steps.","actions":[{"name":"start_tracker","args":{"name":"Steps","kind":"amount","unit":"steps","from":"2026-12-18"}}]}'])
    const doc = sampleDoc()
    const r = await chatTurn({ text: 'start tracking steps from today', doc, ai, status: on, today: TODAY, now: NOW, context: 'Today, 18 Dec' })
    expect(r.source).toBe('ai')
    expect(r.actions).toEqual([{ name: 'start_tracker', args: { name: 'Steps', kind: 'amount', unit: 'steps', from: '2026-12-18' } }])
    expect(ai.calls[0].system).toContain('Today is 2026-12-18 (Friday)')
    expect(ai.calls[0].system).toContain('Screen: Today, 18 Dec')
    const card = previewActions(doc, r.actions, ctx())
    expect(card[0].text).toBe('Start tracking Steps (steps) from 18 Dec')
    const applied = applyActions(doc, r.actions, ctx())
    expect(applied.doc.trackers.some(t => t.name === 'Steps')).toBe(true)
    const undo = doc // the UI keeps the document from before
    expect(undo.trackers.some(t => t.name === 'Steps')).toBe(false)
  })
  it('invalid actions are dropped and reported, valid ones kept', async () => {
    const ai = fakeAI(['{"reply":"ok","actions":[{"name":"log_weight","args":{"kg":"abc"}},{"name":"fly","args":{}},{"name":"log_tracker","args":{"tracker":"Water","amount":300}}]}'])
    const r = await chatTurn({ text: 'some water please and my weight', doc: sampleDoc(), ai, status: on, today: TODAY, now: NOW })
    expect(r.actions).toEqual([{ name: 'log_tracker', args: { tracker: 'Water', amount: 300 } }])
    expect(r.errors).toHaveLength(2)
  })
  it('a non-JSON answer is retried once, then reported', async () => {
    const ai = fakeAI(['Sure! You had a great day.', 'Still not JSON'])
    const r = await chatTurn({ text: 'how is it going overall', doc: sampleDoc(), ai, status: on, today: TODAY, now: NOW })
    expect(ai.calls).toHaveLength(2)
    expect(r.actions).toEqual([])
    expect(r.reply).toMatch(/could not be read/)
  })
  it('questions come back as show_* cards placed after changes', async () => {
    const ai = fakeAI(['{"reply":"Here is your week.","actions":[{"name":"show_summary","args":{"days":7}},{"name":"mark_day","args":{"state":"closed"}}]}'])
    const r = await chatTurn({ text: 'close today and how was my week', doc: sampleDoc(), ai, status: on, today: TODAY, now: NOW })
    expect(r.actions.map(a => a.name)).toEqual(['mark_day', 'show_summary'])
  })
  it('quick commands answer instantly without the AI', async () => {
    const ai = fakeAI([])
    const r = await chatTurn({ text: '2 cigarettes', doc: sampleDoc(), ai, status: on, today: TODAY, now: NOW })
    expect(r.source).toBe('quick')
    expect(ai.calls).toHaveLength(0)
  })
  it('without AI: quick commands still work, anything else explains how to get AI', async () => {
    const off = { available: false, engine: 'none' }
    const q = await chatTurn({ text: 'weight 74.6', doc: sampleDoc(), ai: {}, status: off, today: TODAY, now: NOW })
    expect(q.actions[0].name).toBe('log_weight')
    const r = await chatTurn({ text: 'start tracking steps', doc: sampleDoc(), ai: {}, status: off, today: TODAY, now: NOW })
    expect(r.unavailable).toBe(true)
    expect(r.reply).toMatch(/AI Engine/)
  })
  it('a failing engine is reported, not thrown', async () => {
    const ai = { generate: async () => { throw new Error('model busy') } }
    const r = await chatTurn({ text: 'how was my week?', doc: sampleDoc(), ai, status: on, today: TODAY, now: NOW })
    expect(r.errors[0]).toMatch(/model busy/)
    expect(await aiStatus({ status: async () => { throw new Error('x') } })).toMatchObject({ available: false })
  })
  it('the AI sees remembered foods', async () => {
    const ai = fakeAI(['{"reply":"Logged.","actions":[{"name":"log_food","args":{"items":[{"name":"my usual shake","qty":1}]}}]}'])
    const doc = sampleDoc()
    doc.foods.shake = { key: 'shake', name: 'Shake', kcal: 280, protein: 33, count: 5, hours: Array(24).fill(0), slots: {}, lastUsed: TODAY }
    const r = await chatTurn({ text: 'log my usual shake please', doc, ai, status: on, today: TODAY, now: NOW })
    expect(ai.calls[0].system).toContain('Remembered: Shake 280kcal 33p')
    const { doc: next } = applyActions(doc, r.actions, ctx({ userText: 'log my usual shake please' }))
    expect(next.days[TODAY].food[0]).toMatchObject({ name: 'Shake', kcal: 280 })
  })
})
