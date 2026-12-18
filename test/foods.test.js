import { describe, it, expect } from 'vitest'
import { FOOD_DB, lookupDb, findMemory, resolveFood, learnFood, rememberFood, rankFoods, memoryLine, guessSlot, coreName, searchFoods } from '../src/lib/foods.js'
import { emptyDoc } from '../src/lib/model.js'
import { TODAY } from './helpers.js'

describe('food database', () => {
  it('has ~200 foods with sane numbers', () => {
    expect(FOOD_DB.length).toBeGreaterThanOrEqual(200)
    for (const f of FOOD_DB) {
      expect(f.kcal).toBeGreaterThanOrEqual(0)
      const est = f.protein * 4 + f.carbs * 4 + f.fat * 9
      if (f.kcal > 40 && !['Beer', 'Wine', 'Whisky'].includes(f.name)) expect(Math.abs(est - f.kcal) / f.kcal, f.name).toBeLessThan(0.15)
    }
  })
  it('includes the everyday basics', () => {
    for (const n of ['tea', 'chai', 'roti', 'dal', 'rice', 'paneer', 'curd', 'whey', 'roasted chana', 'buttermilk', 'skimmed milk', 'banana'])
      expect(lookupDb(n), n).not.toBe(null)
    expect(lookupDb('tea').name).toBe('Tea with milk & sugar')
    expect(lookupDb('chaas').name).toBe('Buttermilk')
    expect(lookupDb('zzz unknown thing')).toBe(null)
  })
})

describe('food memory', () => {
  it('learns per-serving values, count, hour and slot', () => {
    const d = emptyDoc(TODAY)
    learnFood(d, { name: 'Whey shake', qty: 2, kcal: 560, protein: 66, carbs: 20, fat: 10, fibre: 0, at: '17:10', slot: 'Post-workout' }, TODAY)
    const f = d.foods['whey shake']
    expect(f.kcal).toBe(280)
    expect(f.protein).toBe(33)
    expect(f.count).toBe(1)
    expect(f.hours[17]).toBe(1)
    expect(f.slots['Post-workout']).toBe(1)
  })
  it('resolves "my usual shake" and fills missing macros from memory first', () => {
    const d = emptyDoc(TODAY)
    rememberFood(d, { name: 'Whey shake', serving: '1 scoop + 300 ml milk', kcal: 280, protein: 33 })
    expect(findMemory(d, 'my usual shake').name).toBe('Whey shake')
    const r = resolveFood(d, { name: 'my usual shake', qty: 1 })
    expect(r.source).toBe('memory')
    expect(r.kcal).toBe(280)
    expect(r.estimate).toBe(false)
  })
  it('falls back to the database, then the given numbers, then an estimate', () => {
    const d = emptyDoc(TODAY)
    expect(resolveFood(d, { name: 'roti', qty: 2 })).toMatchObject({ source: 'database', kcal: 220, protein: 7 })
    expect(resolveFood(d, { name: 'mystery bar', qty: 1, kcal: 200, protein: 10 })).toMatchObject({ source: 'ai', estimate: true, kcal: 200 })
    expect(resolveFood(d, { name: 'mystery bar', qty: 1 })).toMatchObject({ source: 'unknown', estimate: true, kcal: null })
    expect(resolveFood(d, { name: 'roti', qty: 1, kcal: 150 }, { trustGiven: true })).toMatchObject({ source: 'typed', kcal: 150 })
  })
  it('ranks by frequency and time of day', () => {
    const d = emptyDoc(TODAY)
    for (let i = 0; i < 6; i++) learnFood(d, { name: 'Tea', kcal: 90, protein: 2.5, at: '16:00' }, TODAY)
    for (let i = 0; i < 3; i++) learnFood(d, { name: 'Oats', kcal: 150, protein: 5, at: '09:00' }, TODAY)
    learnFood(d, { name: 'Paneer', kcal: 265, protein: 18, at: '21:00' }, '2026-11-01')
    const at = h => rankFoods(d, new Date(2026, 11, 18, h, 0), TODAY).map(f => f.name)
    expect(at(16)[0]).toBe('Tea')
    expect(at(9)[0]).toBe('Oats')
    expect(at(21).indexOf('Paneer')).toBeGreaterThan(-1)
    expect(memoryLine(d, new Date(2026, 11, 18, 16), TODAY)).toMatch(/^Tea 90kcal 2.5p/)
  })
  it('guesses the slot from the food habit or the hour', () => {
    expect(guessSlot(8)).toBe('Breakfast')
    expect(guessSlot(18)).toBe('Evening')
    expect(guessSlot(1)).toBe('Before bed')
    const habit = { slots: { 'Post-workout': 5 }, hours: Array.from({ length: 24 }, (_, h) => (h === 18 ? 5 : 0)) }
    expect(guessSlot(18, habit)).toBe('Post-workout')
  })
  it('search mixes memory and database', () => {
    const d = emptyDoc(TODAY)
    rememberFood(d, { name: 'Protein oats', kcal: 350, protein: 30 })
    const r = searchFoods(d, 'oats')
    expect(r[0].from).toBe('memory')
    expect(r.some(f => f.name === 'Oats with milk')).toBe(true)
    expect(coreName('My usual shake')).toBe('shake')
  })
})
