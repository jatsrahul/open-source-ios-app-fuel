// Rebuilds src/data/foods.json from the readable table scripts/src-data/foods.tsv.
//   node scripts/build-foods.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const num = x => Number(x)
const rows = []
for (const raw of readFileSync(new URL('./src-data/foods.tsv', import.meta.url), 'utf8').split('\n')) {
  const line = raw.trim()
  if (!line || line.startsWith('#')) continue
  const p = line.split('|')
  if (p.length !== 10) throw new Error('Bad row: ' + line)
  rows.push([p[0], p[1], ...p.slice(2, 7).map(num), p[7].split(',').map(s => s.trim()).filter(Boolean), p[8], num(p[9])])
}
const names = new Set(rows.map(r => r[0].toLowerCase()))
if (names.size !== rows.length) throw new Error('Duplicate food names')
const out = {
  source: 'Generic per-serving estimates for common foods (Fuel food database). Values are typical home/restaurant portions; packaged foods vary - scan the label for exact values.',
  cols: ['name', 'serving', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'aliases', 'diet', 'caffeineMg'],
  rows
}
writeFileSync(new URL('../src/data/foods.json', import.meta.url), JSON.stringify(out))
console.log(`${rows.length} foods`)
