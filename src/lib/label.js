// Nutrition-label parser for on-device OCR text (Apple Vision). Rule-based, no AI needed.
// Handles Indian (FSSAI) and international labels: energy in kcal and/or kJ, per 100 g/ml and/or
// per serving columns, %RDA/%DV columns, "Serving size 30 g (1 scoop)", US "Calories 230",
// commas as decimals, and common OCR slips (O for 0, kcaI for kcal).

const KJ_PER_KCAL = 4.184
const FIELDS = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'satFat', 'fibre']

function clean(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/(\d)[oO](?=[\d.,]|\s*[gk%])/g, '$10') // 1O.5 -> 10.5, 2Og -> 20g
    .replace(/(^|\s)[oO](?=[.,]\d)/g, '$10') // O.5 g -> 0.5 g
    .replace(/(\d),(\d)/g, '$1.$2') // 12,5 g -> 12.5 g
    .replace(/kcaI|kca1|kcaL/g, 'kcal')
    .replace(/\bKJ\b|kJ|Kj/g, 'kj')
    .replace(/[|]/g, ' ')
    .split('\n')
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

// Numbers on a line, with their unit; % values (RDA / daily value) are dropped.
function numbers(line) {
  const out = []
  const s = line.toLowerCase()
    .replace(/per\s*100\s*(g|ml|gm)\b/g, ' ')
    .replace(/\(\s*\d+(\.\d+)?\s*(g|ml|gm)\s*\)/g, ' ') // "(30 g)" serving notes inside a line
    .replace(/\btrace\b|\bnil\b/g, '0')
  const re = /([<>]?\s*\d+(?:\.\d+)?)\s*(%|kcal|kj|cal|mg|mcg|µg|ug|gm|g|ml)?/g
  let m
  while ((m = re.exec(s))) {
    const v = parseFloat(m[1].replace(/[<>\s]/g, ''))
    if (!Number.isFinite(v)) continue
    const unit = m[2] || ''
    // a % straight after, possibly after a space ("16 %")
    if (unit === '%' || /^\s*%/.test(s.slice(re.lastIndex))) continue
    out.push({ v, unit })
  }
  return out
}

const LABELS = {
  energy: /\b(energy|calories|calorie|kcal|energie)\b/i,
  protein: /\bprotein/i,
  carbs: /carbohydrate|\bcarbs?\b|total carb/i,
  sugar: /\bsugars?\b/i,
  fat: /\b(total\s+)?fats?\b|\blipids?\b/i,
  satFat: /saturated|sat\.?\s*fat/i,
  fibre: /fib(re|er)/i
}

function kindOf(line) {
  const l = line.toLowerCase()
  if (/^\s*(of which|including)?\s*(added|free)\s+sugar/.test(l)) return 'addedSugar'
  if (LABELS.satFat.test(l)) return 'satFat'
  if (/\btrans\b|mono|poly|mufa|pufa|cholesterol/.test(l)) return null
  if (LABELS.fibre.test(l)) return 'fibre'
  if (LABELS.sugar.test(l) && !LABELS.carbs.test(l)) return 'sugar'
  if (LABELS.carbs.test(l)) return 'carbs'
  if (LABELS.protein.test(l)) return 'protein'
  if (LABELS.fat.test(l)) return 'fat'
  if (LABELS.energy.test(l) && !/from fat/.test(l)) return 'energy'
  return null
}

/** Column order from the header: ['100'], ['serving'], ['100','serving'] or ['serving','100']. */
function columns(lines) {
  // "servings per pack" and "serving size" are not column headers
  const text = lines.join('\n').toLowerCase()
    .replace(/servings?\s*per\s*(pack|container|package|packet|bottle)/g, ' ')
    .replace(/serving\s*size[^\n]*/g, ' ')
  const i100 = text.search(/(per|\/)\s*100\s*(g|ml|gm)|100\s*(g|ml|gm)\s*(contains|provides)|\b100\s*(g|ml)\b(?=[^\n]*(serv|portion|scoop|pack))/)
  let iServ = text.search(/(per|\/)\s*(serv(e|ing)|portion|scoop|pack|bar|piece|cup|bottle|sachet)|amount per serving/)
  // "per 30 g" (any amount but 100) is a serving column too; no regex lookbehind (iOS 15)
  const perN = /per\s*(\d+(?:\.\d+)?)\s*(g|ml|gm)\b/g
  let m
  while ((m = perN.exec(text))) {
    if (Number(m[1]) !== 100) { if (iServ < 0 || m.index < iServ) iServ = m.index; break }
  }
  if (i100 >= 0 && iServ >= 0) return i100 < iServ ? ['100', 'serving'] : ['serving', '100']
  if (i100 >= 0) return ['100']
  if (iServ >= 0) return ['serving']
  return null
}

function servingSize(lines) {
  const text = lines.join('\n')
  const pats = [
    /serving\s*size\s*[:\-]?\s*([^\n]*)/i,
    /per\s*(?:serve|serving|portion|scoop|bar|sachet)\s*(?:size)?\s*[:\-]?\s*\(?([^\n)]*\d[^\n)]*)\)?/i,
    /per\s*(\d+(?:\.\d+)?\s*(?:g|ml|gm))\b/i
  ]
  for (const p of pats) {
    const m = text.match(p)
    if (!m) continue
    const g = m[1].match(/(\d+(?:\.\d+)?)\s*(g|gm|ml)\b/i)
    if (g && Number(g[1]) !== 100) return { grams: Number(g[1]), unit: g[2].toLowerCase() === 'ml' ? 'ml' : 'g', text: m[1].trim().replace(/\s+/g, ' ').slice(0, 40) }
    if (g && Number(g[1]) === 100 && /serving\s*size/i.test(m[0])) return { grams: 100, unit: g[2].toLowerCase() === 'ml' ? 'ml' : 'g', text: m[1].trim().slice(0, 40) }
  }
  return null
}

function servingsPerPack(lines) {
  const lead = lines.join('\n').match(/(?:about\s*)?(\d+(?:\.\d+)?)\s*servings?\s*per\s*(?:pack|container|package|packet|bottle)/i)
  if (lead) return Number(lead[1])
  const m = lines.join('\n').match(/(?:servings?|serves)\s*per\s*(?:pack|container|package|packet|bottle)\s*[:\-]?\s*(?:about\s*|approx\.?\s*)?(\d+(?:\.\d+)?)/i) ||
    lines.join('\n').match(/(?:no\.?\s*of\s*servings|number of servings)\s*[:\-]?\s*(\d+(?:\.\d+)?)/i)
  return m ? Number(m[1]) : null
}

function energyValues(line, next) {
  const nums = numbers(line)
  const kcal = nums.filter(n => n.unit === 'kcal' || n.unit === 'cal').map(n => n.v)
  if (kcal.length) return kcal
  const kj = nums.filter(n => n.unit === 'kj').map(n => n.v)
  const bare = nums.filter(n => !n.unit).map(n => n.v)
  if (kj.length && !bare.length) return kj.map(v => v / KJ_PER_KCAL)
  if (/\bkj\b/i.test(line) && !/kcal|calor/i.test(line)) return bare.map(v => v / KJ_PER_KCAL)
  if (bare.length) return bare
  if (next) return energyValues(next, null)
  return []
}

/**
 * Parse OCR text. Returns
 * { per100, perServing, serving:{grams,unit,text}|null, servingsPerPack, basis, warnings, found }
 * where per100 / perServing are { kcal, protein, carbs, sugar, fat, satFat, fibre } or null.
 */
export function parseLabel(text) {
  const lines = clean(text)
  const cols = columns(lines)
  const serving = servingSize(lines)
  const vals = {} // field -> [col values]
  let kcalFromKcalLine = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const kind = kindOf(line)
    if (!kind || kind === 'addedSugar') continue
    const next = lines[i + 1] && !kindOf(lines[i + 1]) && /^[\d\s.<>%a-z()/]*$/i.test(lines[i + 1]) ? lines[i + 1] : null
    if (kind === 'energy') {
      const isKcalLine = /kcal|calor/i.test(line)
      const v = energyValues(line, next)
      if (!v.length) continue
      // prefer a kcal line over a kJ-only line; keep the first good one
      if (!vals.kcal || (isKcalLine && !kcalFromKcalLine)) { vals.kcal = v; kcalFromKcalLine = isKcalLine }
      continue
    }
    let nums = numbers(line).filter(n => !['kcal', 'kj', 'cal'].includes(n.unit))
    if (!nums.length && next) nums = numbers(next)
    if (!nums.length) continue
    const v = nums.map(n => (n.unit === 'mg' ? n.v / 1000 : n.v))
    if (!vals[kind]) vals[kind] = v
  }
  const found = Object.keys(vals)
  const warnings = []
  const nCols = Math.max(1, ...Object.values(vals).map(v => v.length))
  let order = cols
  if (!order) order = nCols >= 2 ? ['100', 'serving'] : serving ? ['serving'] : ['100']
  const pick = colName => {
    const idx = order.indexOf(colName)
    if (idx < 0) return null
    const o = {}
    let any = false
    for (const f of FIELDS) {
      const arr = vals[f]
      const v = arr ? (arr[idx] ?? (order.length > 1 && arr.length === 1 && idx === 0 ? arr[0] : undefined)) : undefined
      o[f] = v == null ? null : Math.round(v * 10) / 10
      if (v != null) any = true
    }
    return any ? o : null
  }
  let per100 = pick('100')
  let perServing = pick('serving')
  for (const o of [per100, perServing]) {
    if (!o) continue
    if (o.kcal == null && (o.protein != null || o.carbs != null || o.fat != null)) {
      o.kcal = Math.round((o.protein || 0) * 4 + (o.carbs || 0) * 4 + (o.fat || 0) * 9)
      warnings.push('Energy was not readable; calories worked out from protein, carbs and fat.')
    } else if (o.kcal != null && o.protein != null && o.carbs != null && o.fat != null) {
      const est = o.protein * 4 + o.carbs * 4 + o.fat * 9
      if (est > 20 && Math.abs(est - o.kcal) / Math.max(est, o.kcal) > 0.35) warnings.push('Calories do not match the macros; please check the numbers.')
    }
  }
  if (per100) for (const f of ['protein', 'carbs', 'fat', 'fibre', 'sugar']) if (per100[f] > 100) { per100[f] = null; warnings.push(`${f} per 100 g looked wrong and was dropped.`) }
  // derive the missing column from the serving size
  if (per100 && !perServing && serving && serving.grams) {
    perServing = {}
    for (const f of FIELDS) perServing[f] = per100[f] == null ? null : Math.round(per100[f] * serving.grams) / 100
  }
  if (perServing && !per100 && serving && serving.grams) {
    per100 = {}
    for (const f of FIELDS) per100[f] = perServing[f] == null ? null : Math.round((perServing[f] * 100 / serving.grams) * 10) / 10
  }
  if (!found.length) warnings.push('No nutrition values found. Try a sharper, straight-on photo of the table.')
  return {
    per100, perServing, serving, servingsPerPack: servingsPerPack(lines),
    basis: perServing ? 'serving' : per100 ? '100g' : null,
    columns: order, warnings, found
  }
}

/**
 * A loggable food item from a parsed label.
 * basis 'serving': `amount` servings; basis '100g': `amount` grams.
 */
export function labelToItem(parsed, { name = 'Scanned food', basis, amount = 1 } = {}) {
  const b = basis || parsed.basis
  const src = b === 'serving' ? parsed.perServing : parsed.per100
  if (!src) return null
  const k = b === 'serving' ? amount : amount / 100
  const r = v => (v == null ? null : Math.round(v * k * 10) / 10)
  const serving = b === 'serving'
    ? (parsed.serving ? `${parsed.serving.grams} ${parsed.serving.unit}` : '1 serving')
    : `${amount} ${parsed.serving?.unit || 'g'}`
  return {
    name, qty: b === 'serving' ? amount : 1, serving,
    kcal: r(src.kcal), protein: r(src.protein), carbs: r(src.carbs), fat: r(src.fat), fibre: r(src.fibre) ?? 0
  }
}
