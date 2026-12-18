import { describe, it, expect } from 'vitest'
import { importJson, importLegacy, detectFormat, exportJson, exportCsv } from '../src/lib/importer.js'
import { emptyDoc, findTracker, dayValue, activeOn } from '../src/lib/model.js'
import { TODAY, sampleDoc } from './helpers.js'

// Generic example in the older tracker's export shape (no real person's data).
const LEGACY = {
  profile: { age: 28, sex: 'Male', heightCm: 172, weightKg: 70, goal: 'Recomp', diet: 'Vegetarian' },
  days: {
    '2026-10-01': {
      meals: [
        { name: 'Tea with milk and sugar', kcal: 90, p: 2.5, c: 14, f: 2.6, fib: 0, slot: 'Evening', at: '2026-10-01T16:20:00', source: 'chat' },
        { name: 'Whey protein', kcal: 120, p: 24, c: 3, f: 1.5, fib: 0, slot: 'Post-workout', at: '18:05', source: 'label' }
      ],
      water: 2000, cigs: 4, cigsRegular: 3, cigsSmall: 1, cigsNote: 'two after dinner', caffeine: 120,
      weightKg: 70.4, sleep: { bed: '01:30', wake: '09:00', hours: 7.5 }, workout: { status: 'done', type: 'Legs', mins: 60 },
      supps: { Probiotic: true, B12: true, Iron: false }, nrt: { patch: 1, gum: 2 }, vitC: true, closed: true
    },
    '2026-10-02': { notLogged: true },
    '2026-10-03': { meals: [{ name: 'Tea with milk and sugar', kcal: 90, p: 2.5, c: 14, f: 2.6, slot: 'Evening', at: '16:30' }], water: 6, cigs: 2 }
  }
}

describe('import', () => {
  it('detects formats', () => {
    expect(detectFormat(LEGACY)).toBe('legacy')
    expect(detectFormat(sampleDoc())).toBe('fuel')
    expect(detectFormat({ hello: 1 })).toBe(null)
  })
  it('maps the older tracker export into Fuel', () => {
    const { doc, report } = importJson(emptyDoc(TODAY), LEGACY, TODAY)
    expect(report).toMatchObject({ kind: 'legacy', days: 3, foods: 3 })
    const d1 = doc.days['2026-10-01']
    expect(d1.state).toBe('closed')
    expect(doc.days['2026-10-02'].state).toBe('not_logged')
    expect(d1.food.map(f => [f.name, f.at, f.protein])).toEqual([['Tea with milk and sugar', '16:20', 2.5], ['Whey protein', '18:05', 24]])
    const v = (n, d = '2026-10-01', variant) => dayValue(doc, findTracker(doc, n), d, variant)
    expect(v('water')).toBe(2000)
    expect(v('water', '2026-10-03')).toBe(1500) // 6 glasses
    expect(v('cigarettes')).toBe(4)
    expect(v('cigarettes', '2026-10-01', 'small')).toBe(1)
    expect(d1.entries.find(e => e.variant === 'regular').note).toBe('two after dinner')
    expect(v('caffeine')).toBe(120)
    expect(v('weight')).toBe(70.4)
    expect(v('sleep')).toBe(7.5)
    expect(v('workout')).toBe(1)
    expect(v('supplements')).toBe(2)
    expect(findTracker(doc, 'supplements').items).toContain('Probiotic')
    expect(v('nicotine replacement')).toBe(3)
    expect(v('vitamin c food')).toBe(1)
    expect(activeOn(findTracker(doc, 'cigarettes'), '2026-10-01')).toBe(true)
    expect(doc.foods['tea milk and sugar'].count).toBe(2)
    expect(doc.profile).toMatchObject({ age: 28, sex: 'male', heightCm: 172, goal: 'recomp', diet: 'veg' })
  })
  it('importing the same file twice does not double anything', () => {
    const once = importLegacy(emptyDoc(TODAY), LEGACY).doc
    const twice = importLegacy(once, LEGACY).doc
    expect(twice.days['2026-10-01'].food).toHaveLength(2)
    expect(twice.days['2026-10-01'].entries).toHaveLength(once.days['2026-10-01'].entries.length)
  })
  it('restores a Fuel backup and refuses newer ones', () => {
    const d = sampleDoc()
    d.days[TODAY] = { state: 'open', food: [{ id: 'a', name: 'Tea', kcal: 90 }], entries: [] }
    const back = JSON.parse(exportJson(d))
    const { doc, report } = importJson(emptyDoc(TODAY), back, TODAY)
    expect(report.kind).toBe('fuel')
    expect(doc.days[TODAY].food[0].name).toBe('Tea')
    expect(() => importJson(emptyDoc(TODAY), { ...back, schema: 99 }, TODAY)).toThrow(/newer version/)
    expect(() => importJson(emptyDoc(TODAY), { nope: true }, TODAY)).toThrow(/not a Fuel backup/)
  })
  it('exports CSV with one row per entry', () => {
    const { doc } = importLegacy(emptyDoc(TODAY), LEGACY)
    const csv = exportCsv(doc).trim().split('\n')
    expect(csv[0]).toBe('date,time,type,name,amount,unit,variant,kcal,protein_g,carbs_g,fat_g,fibre_g,slot,note,day_state')
    expect(csv.some(l => l.startsWith('2026-10-01,16:20,food,Tea with milk and sugar'))).toBe(true)
    expect(csv.some(l => l.includes('tracker,Sleep,7.5,h,01:30-09:00'))).toBe(true)
    expect(csv.some(l => l.startsWith('2026-10-02,,day'))).toBe(true)
  })
})
