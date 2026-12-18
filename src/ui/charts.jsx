// Charts drawn as plain SVG: the thali plate, rings, bar and line charts, sparklines.
// Thin marks, 4 px rounded data ends on the baseline, 2 px gaps, recessive grid, one y-axis.
// Tap a bar or point to read its value under the chart (the hover layer on a phone).
import { useState } from 'preact/hooks'
import { shortDate, weekdayShort } from '../lib/dates.js'

export const cv = name => `var(--${name || 'methi'})`
const fmt = (v, dp = 0) => (v == null ? '–' : (Math.round(v * 10 ** dp) / 10 ** dp).toLocaleString('en-IN'))

function Arc({ cx, cy, r, w, p, color, track = 'var(--track)' }) {
  const c = 2 * Math.PI * r
  const pp = Math.max(0, Math.min(1, p || 0))
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={track} stroke-width={w} />
      {pp > 0 && <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} stroke-width={w} stroke-linecap="round"
        stroke-dasharray={`${c} ${c}`} stroke-dashoffset={c * (1 - pp)} transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: 'stroke-dashoffset .5s cubic-bezier(.2,.8,.2,1)' }} />}
    </g>
  )
}

/**
 * The thali: a big protein ring in the middle of the plate and four katoris (small bowls) on the
 * rim for calories, carbs, fat and fibre.
 */
export function Plate({ totals, targets }) {
  const k = (key, color, label, unit, x, y) => {
    const v = totals[key] || 0, t = targets[key] || 1
    const over = key === 'kcal' && v > t * 1.08
    return (
      <g key={key}>
        <circle cx={x} cy={y} r={44} fill="var(--surface)" stroke="var(--plate-rim)" stroke-width="1.5" />
        <Arc cx={x} cy={y} r={33} w={8} p={v / t} color={over ? 'var(--bad)' : cv(color)} />
        <text x={x} y={y + 2} text-anchor="middle" class="num" style={{ fontSize: '17px', fontWeight: 750, fill: 'var(--ink)' }}>{fmt(v)}</text>
        <text x={x} y={y + 17} text-anchor="middle" style={{ fontSize: '10.5px', fill: 'var(--muted)', fontWeight: 700 }}>{label}</text>
      </g>
    )
  }
  const pv = totals.protein || 0, pt = targets.protein || 1
  return (
    <svg viewBox="0 0 360 300" class="chart" role="img"
      aria-label={`Protein ${fmt(pv)} of ${pt} grams. Calories ${fmt(totals.kcal)} of ${targets.kcal}. Carbs ${fmt(totals.carbs)} of ${targets.carbs} g. Fat ${fmt(totals.fat)} of ${targets.fat} g. Fibre ${fmt(totals.fibre)} of ${targets.fibre} g.`}>
      <defs>
        <radialGradient id="plateg" cx="50%" cy="42%" r="60%">
          <stop offset="0%" stop-color="var(--surface)" />
          <stop offset="100%" stop-color="var(--plate)" />
        </radialGradient>
      </defs>
      <circle cx="180" cy="150" r="136" fill="var(--plate)" />
      <circle cx="180" cy="150" r="120" fill="url(#plateg)" stroke="var(--plate-rim)" stroke-width="1.5" />
      <Arc cx={180} cy={150} r={78} w={17} p={pv / pt} color={pv >= pt ? 'var(--good)' : cv('methi')} />
      {pv > pt && <Arc cx={180} cy={150} r={78} w={5} p={(pv - pt) / pt} color="var(--haldi)" track="transparent" />}
      <text x="180" y="146" text-anchor="middle" class="num" style={{ fontSize: '44px', fontWeight: 780, fill: 'var(--ink)', letterSpacing: '-1px' }}>{fmt(pv)}</text>
      <text x="180" y="170" text-anchor="middle" style={{ fontSize: '13px', fill: 'var(--muted)', fontWeight: 700 }}>of {pt} g protein</text>
      <text x="180" y="190" text-anchor="middle" style={{ fontSize: '12px', fill: pv >= pt ? 'var(--good)' : 'var(--muted)', fontWeight: 700 }}>
        {pv >= pt ? 'Target reached' : `${fmt(pt - pv)} g to go`}
      </text>
      {k('kcal', 'haldi', 'kcal', '', 52, 52)}
      {k('carbs', 'steel', 'carbs g', 'g', 308, 52)}
      {k('fat', 'toor', 'fat g', 'g', 52, 248)}
      {k('fibre', 'leaf', 'fibre g', 'g', 308, 248)}
    </svg>
  )
}

export function Ring({ value, max, color, size = 44, w = 6, label }) {
  const r = (size - w) / 2
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      <Arc cx={size / 2} cy={size / 2} r={r} w={w} p={max ? value / max : 0} color={color} />
    </svg>
  )
}

function niceMax(v) {
  if (!v || v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}

const dayLabel = (d, n) => (n <= 8 ? weekdayShort(d).slice(0, 2) : shortDate(d))

/** A rounded-top bar path from the baseline (4 px corner, flat on the axis). */
function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

/**
 * Bars per day. data: [{date, value, target?, parts?:[{value,color,name}]}].
 * Bars that meet the goal are solid; others lighter (goalDir 'min'); for 'max' goals the reverse.
 */
export function Bars({ data, color = 'methi', unit = '', height = 150, goalDir = 'min', dp = 0, label, showTarget = true }) {
  const [sel, setSel] = useState(null)
  const W = 340, H = height, L = 34, B = 20, T = 8
  const vals = data.flatMap(d => [d.value || 0, showTarget ? d.target || 0 : 0])
  const max = niceMax(Math.max(...vals, 0) * 1.05)
  const n = data.length
  const slot = (W - L) / n
  const bw = Math.max(2, slot - 2)
  const y = v => T + (H - T - B) * (1 - v / max)
  const ticks = [0, max / 2, max]
  const every = n <= 8 ? 1 : n <= 14 ? 2 : n <= 31 ? 7 : 14
  const s = sel != null ? data[sel] : null
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label={label}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} class="grid" />
            <text x={L - 6} y={y(t) + 4} text-anchor="end">{fmt(t, max < 10 ? 1 : 0)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = L + i * slot + 1
          const hit = d.target ? (goalDir === 'max' ? (d.value || 0) <= d.target : (d.value || 0) >= d.target * 0.9) : true
          const op = sel === i ? 1 : hit ? 0.95 : 0.45
          let parts = null
          if (d.parts && d.parts.length) {
            let acc = 0
            parts = d.parts.filter(p => p.value > 0).map((p, j, arr) => {
              const y1 = y(acc + p.value), y0 = y(acc)
              acc += p.value
              const top = j === arr.length - 1
              const h = Math.max(0, y0 - y1 - (j > 0 ? 2 : 0))
              return top ? <path key={j} d={barPath(x, y1, bw, h)} fill={cv(p.color)} opacity={op} />
                : <rect key={j} x={x} y={y1} width={bw} height={h} fill={cv(p.color)} opacity={op} />
            })
          }
          return (
            <g key={d.date} onClick={() => setSel(sel === i ? null : i)}>
              <rect x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" />
              {parts || (d.value > 0 && <path d={barPath(x, y(d.value), bw, y(0) - y(d.value))} fill={cv(color)} opacity={op} />)}
              {showTarget && d.target > 0 && <line x1={x - 1} x2={x + bw + 1} y1={y(d.target)} y2={y(d.target)} class="target" />}
              {i % every === (n - 1) % every && <text x={x + bw / 2} y={H - 5} text-anchor="middle">{dayLabel(d.date, n)}</text>}
            </g>
          )
        })}
      </svg>
      <div class="tip" aria-live="polite">
        {s ? `${weekdayShort(s.date)} ${shortDate(s.date)}: ${s.value == null ? 'nothing logged' : fmt(s.value, dp) + (unit ? ' ' + unit : '')}${s.target ? ` · goal ${fmt(s.target, dp)}` : ''}${s.parts ? ' · ' + s.parts.filter(p => p.value).map(p => `${p.name} ${fmt(p.value, dp)}`).join(', ') : ''}`
          : <span class="muted">Tap a bar to read it</span>}
      </div>
    </div>
  )
}

/** Line with dots; optional second series (e.g. 7-day average) drawn thinner. */
export function Line({ data, avg, color = 'leaf', unit = '', height = 150, dp = 1, label, target }) {
  const [sel, setSel] = useState(null)
  const W = 340, H = height, L = 34, B = 20, T = 10
  const vals = [...data.map(d => d.value), ...(avg || []).map(d => d.value), target].filter(v => v != null)
  if (!vals.length) return <div class="empty-state small">No data yet</div>
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (hi - lo < 1) { lo -= 0.5; hi += 0.5 }
  const pad = (hi - lo) * 0.15
  lo -= pad; hi += pad
  const n = data.length
  const x = i => L + (n === 1 ? (W - L) / 2 : (i * (W - L - 8)) / (n - 1)) + 4
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo))
  const path = pts => {
    let d = '', pen = false
    pts.forEach((p, i) => {
      if (p.value == null) { pen = false; return }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`
      pen = true
    })
    return d
  }
  const every = n <= 8 ? 1 : n <= 14 ? 2 : n <= 31 ? 7 : 14
  const s = sel != null ? data[sel] : null
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad]
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} class="chart" role="img" aria-label={label}
        onClick={e => {
          const r = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - r.left) / r.width) * W
          let best = 0, bd = 1e9
          data.forEach((_, i) => { const dd = Math.abs(x(i) - px); if (dd < bd) { bd = dd; best = i } })
          setSel(best)
        }}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} class="grid" />
            <text x={L - 6} y={y(t) + 4} text-anchor="end">{fmt(t, hi - lo < 10 ? 1 : 0)}</text>
          </g>
        ))}
        {target != null && <line x1={L} x2={W} y1={y(target)} y2={y(target)} class="target" />}
        {avg && <path d={path(avg)} fill="none" stroke={cv(color)} stroke-width="2" opacity="0.45" stroke-linejoin="round" />}
        <path d={path(data)} fill="none" stroke={cv(color)} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        {data.map((p, i) => p.value != null && (
          <circle key={i} cx={x(i)} cy={y(p.value)} r={sel === i ? 6 : 4} fill={cv(color)} stroke="var(--surface)" stroke-width="2" />
        ))}
        {sel != null && <line x1={x(sel)} x2={x(sel)} y1={T} y2={H - B} stroke="var(--muted)" stroke-width="1" opacity=".5" />}
        {data.map((d, i) => i % every === (n - 1) % every && <text key={d.date} x={x(i)} y={H - 5} text-anchor="middle">{dayLabel(d.date, n)}</text>)}
      </svg>
      <div class="tip" aria-live="polite">
        {s ? `${weekdayShort(s.date)} ${shortDate(s.date)}: ${s.value == null ? 'nothing logged' : fmt(s.value, dp) + ' ' + unit}${avg && avg[sel]?.value != null ? ` · 7-day average ${fmt(avg[sel].value, dp)} ${unit}` : ''}`
          : <span class="muted">Tap the chart to read a day</span>}
      </div>
    </div>
  )
}

/** Tiny trend line for lists. */
export function Spark({ values, color = 'methi', w = 90, h = 30, bars = false }) {
  const xs = values.map(v => (v == null ? null : v))
  const nums = xs.filter(v => v != null)
  if (!nums.length) return <svg width={w} height={h} aria-hidden="true" />
  const hi = Math.max(...nums, 1), lo = bars ? 0 : Math.min(...nums)
  const n = xs.length
  const X = i => (n === 1 ? w / 2 : (i * (w - 4)) / (n - 1) + 2)
  const Y = v => h - 3 - ((v - lo) / (hi - lo || 1)) * (h - 6)
  if (bars) {
    const bw = Math.max(1.5, w / n - 1.5)
    return (
      <svg width={w} height={h} aria-hidden="true">
        {xs.map((v, i) => v ? <rect key={i} x={i * (w / n)} y={Y(v)} width={bw} height={h - 3 - Y(v)} rx="1" fill={cv(color)} /> : null)}
      </svg>
    )
  }
  let d = '', pen = false
  xs.forEach((v, i) => { if (v == null) { pen = false; return } d += `${pen ? 'L' : 'M'}${X(i)},${Y(v)}`; pen = true })
  return <svg width={w} height={h} aria-hidden="true"><path d={d} fill="none" stroke={cv(color)} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
}

/** Workout strip: one dot per day (done / partial / skipped / nothing). */
export function DotStrip({ data, color = 'methi' }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${data.length}, 1fr)`, gap: '3px' }} role="list">
      {data.map(d => {
        const v = d.value
        const style = v === 1 ? { background: cv(color) } : v === 0.5 ? { background: `linear-gradient(90deg, ${cv(color)} 50%, var(--track) 50%)` }
          : v === 0 ? { background: 'transparent', border: '1.5px solid var(--muted)' } : { background: 'var(--track)' }
        return <div role="listitem" key={d.date} title={`${shortDate(d.date)}: ${v === 1 ? 'done' : v === 0.5 ? 'partial' : v === 0 ? 'skipped' : 'nothing'}`}
          aria-label={`${shortDate(d.date)}: ${v === 1 ? 'done' : v === 0.5 ? 'partial' : v === 0 ? 'skipped' : 'nothing logged'}`}
          style={{ height: '18px', borderRadius: '5px', ...style }} />
      })}
    </div>
  )
}
