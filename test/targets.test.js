import { describe, it, expect } from 'vitest'
import { bmr, targetsFor, targetsForDay, isTrainingDay } from '../src/lib/targets.js'
import { dayEnsure } from '../src/lib/model.js'
import { sampleDoc } from './helpers.js'

const p = { age: 30, sex: 'male', heightCm: 175, weightKg: 75, activity: 'light', goal: 'maintain' }

describe('targets', () => {
  it('uses Mifflin-St Jeor', () => {
    expect(bmr(p)).toBe(10 * 75 + 6.25 * 175 - 150 + 5)
    expect(bmr({ ...p, sex: 'female' })).toBe(10 * 75 + 6.25 * 175 - 150 - 161)
  })
  it('protein is 1.6-2.0 g/kg depending on goal', () => {
    expect(targetsFor(p).protein).toBe(120)
    expect(targetsFor({ ...p, goal: 'cut' }).protein).toBe(150)
    expect(targetsFor({ ...p, goal: 'recomp' }).protein).toBe(150)
    expect(targetsFor({ ...p, goal: 'gain' }).protein).toBe(135)
  })
  it('training days eat more than rest days; leg days a bit more carbs', () => {
    const rest = targetsFor(p, {}, { training: false })
    const train = targetsFor(p, {}, { training: true })
    const legs = targetsFor(p, {}, { training: true, legDay: true })
    expect(train.kcal).toBeGreaterThan(rest.kcal)
    expect(legs.carbs).toBeGreaterThan(train.carbs)
    expect(legs.protein).toBe(train.protein)
  })
  it('cutting is below maintenance, gaining above', () => {
    const m = targetsFor(p).kcal
    expect(targetsFor({ ...p, goal: 'cut' }).kcal).toBeLessThan(m)
    expect(targetsFor({ ...p, goal: 'gain' }).kcal).toBeGreaterThan(m)
  })
  it('macros add up and fibre scales with calories', () => {
    const t = targetsFor(p, {}, { training: true })
    expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal)).toBeLessThanOrEqual(5)
    expect(t.fibre).toBeGreaterThanOrEqual(25)
  })
  it('manual goals override computed ones', () => {
    expect(targetsFor(p, { protein: 160, kcal: 2100 }).protein).toBe(160)
    expect(targetsFor(p, { protein: 160, kcal: 2100 }).kcal).toBe(2100)
  })
  it('works with an empty profile', () => {
    const t = targetsFor({})
    expect(t.kcal).toBeGreaterThan(1200)
    expect(t.protein).toBeGreaterThan(100)
  })
  it('uses the logged workout and latest weight for a day', () => {
    const d = sampleDoc()
    expect(isTrainingDay(d.profile, '2026-12-18')).toBe(true) // Friday
    const day = dayEnsure(d, '2026-12-18')
    day.entries.push({ id: 'w', t: 'workout', status: 'skipped' })
    expect(targetsForDay(d, '2026-12-18').training).toBe(false)
    day.entries = [{ id: 'w', t: 'workout', status: 'done', type: 'Legs' }, { id: 'k', t: 'weight', amount: 80 }]
    const t = targetsForDay(d, '2026-12-18')
    expect(t.legDay).toBe(true)
    expect(t.protein).toBe(160)
  })
})
