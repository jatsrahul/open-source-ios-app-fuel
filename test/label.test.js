import { describe, it, expect } from 'vitest'
import { parseLabel, labelToItem } from '../src/lib/label.js'

const WHEY = `NUTRITIONAL INFORMATION
Serving Size: 1 Scoop (33 g)
Servings per pack: 30
Nutrient Per 100 g Per Serving (33 g) %RDA*
Energy (kcal) 394 130 6.5%
Protein (g) 78.8 26 52%
Carbohydrate (g) 9.1 3
of which Sugars (g) 3.0 1
Added Sugars (g) 0 0 0%
Total Fat (g) 5.2 1.7
Saturated Fat (g) 3.0 1.0
Trans Fat (g) 0.1 0.03
Cholesterol (mg) 45 15
Dietary Fibre (g) 0.5 0.2
Sodium (mg) 310 102
*RDA based on 2000 kcal diet`

const BISCUIT = `Nutrition Information (Approx.)
Per 100 g of product
Energy 2008 kJ / 480 kcal
Protein 6.8 g
Carbohydrate 68.2 g
- Total Sugars 24.0 g
- Added Sugars 22.5 g
Total Fat 20.1 g
Saturated Fat 9.8 g
Trans Fat 0.1 g
Sodium 380 mg`

const US = `Nutrition Facts
8 servings per container
Serving size 2/3 cup (55g)
Amount per serving
Calories 230
% Daily Value*
Total Fat 8g 10%
Saturated Fat 1g 5%
Trans Fat 0g
Cholesterol 0mg 0%
Sodium 160mg 7%
Total Carbohydrate 37g 13%
Dietary Fiber 4g 14%
Total Sugars 12g
Includes 10g Added Sugars 20%
Protein 3g`

const NOISY = `NUTRITION FACTS
per 100g   per serve (25g)
Energy
1950 kJ  488 kJ
Energy
466 kcaI  117 kcal
Protein  1O,5 g  2,6 g
Carbohydrates 62,0 g 15,5 g
of which sugars 30,1 g 7,5 g
Fat 19,2 g 4,8 g
Fibre 4,1 g 1,0 g`

const MILK = `NUTRITIONAL INFORMATION PER 100 ml (APPROX.)
ENERGY 54 kcal
PROTEIN 5.0 g
CARBOHYDRATE 4.8 g
TOTAL SUGARS 4.8 g
ADDED SUGARS 0 g
FAT 1.5 g
SATURATED FAT 1.0 g
CALCIUM 150 mg
Pack size 200 ml`

const KJ_ONLY = `Typical values per 100g
Energy (kJ) 1500
Fat 10 g
Carbohydrate 50 g
Protein 12 g`

const SPLIT_SERVING_FIRST = `Nutrition per serving (40 g) and per 100 g
Per serving Per 100 g
Energy 160 kcal 400 kcal
Protein 8 g 20 g
Carbohydrate 20 g 50 g
Fat 5.2 g 13 g
Dietary fibre 2.4 g 6 g`

describe('label parser', () => {
  it('Indian two-column label with %RDA', () => {
    const r = parseLabel(WHEY)
    expect(r.columns).toEqual(['100', 'serving'])
    expect(r.serving).toMatchObject({ grams: 33, unit: 'g' })
    expect(r.servingsPerPack).toBe(30)
    expect(r.per100).toMatchObject({ kcal: 394, protein: 78.8, carbs: 9.1, sugar: 3, fat: 5.2, satFat: 3, fibre: 0.5 })
    expect(r.perServing).toMatchObject({ kcal: 130, protein: 26, carbs: 3, fat: 1.7, fibre: 0.2 })
    expect(r.basis).toBe('serving')
    expect(r.warnings).toEqual([])
  })
  it('per 100 g only, kJ and kcal on one line', () => {
    const r = parseLabel(BISCUIT)
    expect(r.per100).toMatchObject({ kcal: 480, protein: 6.8, carbs: 68.2, sugar: 24, fat: 20.1, satFat: 9.8 })
    expect(r.perServing).toBe(null)
    expect(r.basis).toBe('100g')
    const item = labelToItem(r, { name: 'Biscuits', amount: 50 })
    expect(item).toMatchObject({ kcal: 240, protein: 3.4, serving: '50 g' })
  })
  it('US Nutrition Facts (per serving, % daily value ignored)', () => {
    const r = parseLabel(US)
    expect(r.serving).toMatchObject({ grams: 55 })
    expect(r.servingsPerPack).toBe(8)
    expect(r.perServing).toMatchObject({ kcal: 230, fat: 8, carbs: 37, fibre: 4, sugar: 12, protein: 3 })
    expect(r.per100.kcal).toBe(418.2)
  })
  it('OCR noise: decimal commas, O for 0, kcaI, values on the next line', () => {
    const r = parseLabel(NOISY)
    expect(r.per100).toMatchObject({ kcal: 466, protein: 10.5, carbs: 62, sugar: 30.1, fat: 19.2, fibre: 4.1 })
    expect(r.perServing).toMatchObject({ kcal: 117, protein: 2.6, carbs: 15.5, fat: 4.8, fibre: 1 })
    expect(r.serving.grams).toBe(25)
  })
  it('per 100 ml drink with pack size, calcium in mg ignored', () => {
    const r = parseLabel(MILK)
    expect(r.per100).toMatchObject({ kcal: 54, protein: 5, carbs: 4.8, fat: 1.5 })
    const item = labelToItem(r, { name: 'Milk', amount: 200 })
    expect(item).toMatchObject({ kcal: 108, protein: 10 })
  })
  it('kJ-only energy is converted to kcal', () => {
    const r = parseLabel(KJ_ONLY)
    expect(r.per100.kcal).toBe(358.5)
    expect(r.per100.protein).toBe(12)
  })
  it('serving column first', () => {
    const r = parseLabel(SPLIT_SERVING_FIRST)
    expect(r.columns).toEqual(['serving', '100'])
    expect(r.perServing).toMatchObject({ kcal: 160, protein: 8, fibre: 2.4 })
    expect(r.per100).toMatchObject({ kcal: 400, protein: 20, fibre: 6 })
    expect(r.serving.grams).toBe(40)
  })
  it('works out calories when energy is unreadable, and flags garbage', () => {
    const r = parseLabel('Per 100 g\nProtein 20 g\nCarbohydrate 50 g\nFat 10 g')
    expect(r.per100.kcal).toBe(370)
    expect(r.warnings[0]).toMatch(/worked out/)
    const g = parseLabel('hello world\nbest before 12/2027')
    expect(g.found).toEqual([])
    expect(g.basis).toBe(null)
    expect(g.warnings[0]).toMatch(/No nutrition values/)
  })
  it('turns servings into a loggable item', () => {
    const item = labelToItem(parseLabel(WHEY), { name: 'Whey', amount: 2 })
    expect(item).toMatchObject({ name: 'Whey', qty: 2, kcal: 260, protein: 52, serving: '33 g' })
  })
})
