// One chart for any metric (protein, kcal, a tracker), shared by Trends, Trackers and chat cards.
import { Bars, Line, DotStrip, cv } from './charts.jsx'
import { series, rolling, resolveMetric, summary, avg } from '../lib/stats.js'
import { fmtNum } from '../lib/model.js'
import { shortDate } from '../lib/dates.js'

const PALETTE = ['methi', 'haldi', 'steel', 'chili', 'leaf', 'plum', 'toor', 'teal']

export function variantColors(t) {
  const rest = PALETTE.filter(c => c !== t.color)
  return (t.variants || []).map((v, i) => (i === 0 ? t.color : rest[i % rest.length]))
}

export function MetricChart({ doc, metric, days = 14, end, height = 150 }) {
  const m = typeof metric === 'string' ? resolveMetric(doc, metric) : metric
  if (!m) return <div class="empty-state small">Nothing called “{metric}” to chart.</div>
  const data = series(doc, m, days, end)
  const label = `${m.label}, last ${days} days`
  if (!data.some(d => d.value != null)) return <div class="empty-state small">No {m.label.toLowerCase()} logged in the last {days} days.</div>
  if (m.kind === 'macro') {
    return <Bars data={data} color={m.color} unit={m.unit} height={height} goalDir={m.key === 'kcal' ? 'max' : 'min'} label={label} />
  }
  const t = m.tracker
  if (t.kind === 'workout') {
    const done = data.filter(d => d.value === 1).length, part = data.filter(d => d.value === 0.5).length, skip = data.filter(d => d.value === 0).length
    return (
      <div>
        <DotStrip data={data} color={t.color} />
        <div class="legend">
          <span><i style={{ background: cv(t.color) }} />Done {done}</span>
          <span><i style={{ background: `linear-gradient(90deg, ${cv(t.color)} 50%, var(--track) 50%)` }} />Partial {part}</span>
          <span><i style={{ border: '1.5px solid var(--muted)', height: '8px' }} />Skipped {skip}</span>
        </div>
      </div>
    )
  }
  if (t.agg === 'last') {
    const avg7 = rolling(data, 7)
    return (
      <div>
        <Line data={data} avg={avg7} color={t.color} unit={t.unit} height={height} label={label} target={t.goal ?? undefined} />
        <div class="legend"><span><i style={{ background: cv(t.color) }} />{t.name}</span><span><i style={{ background: cv(t.color), opacity: 0.45 }} />7-day average</span></div>
      </div>
    )
  }
  if (t.variants && t.variants.length > 1) {
    const colors = variantColors(t)
    const stacked = data.map(d => ({ ...d, parts: t.variants.map((v, i) => ({ name: v.name, value: d.parts?.[v.id] || 0, color: colors[i] })) }))
    // entries without a variant (older data) count towards the first one
    for (const d of stacked) { const known = d.parts.reduce((s, p) => s + p.value, 0); if (d.value && d.value > known) d.parts[0].value += d.value - known }
    return (
      <div>
        <Bars data={stacked} unit={t.unit} height={height} goalDir={t.goalDir} label={label} dp={1} />
        <div class="legend">{t.variants.map((v, i) => <span key={v.id}><i style={{ background: cv(colors[i]) }} />{v.name}</span>)}</div>
      </div>
    )
  }
  return <Bars data={data} color={t.color} unit={t.kind === 'sleep' ? 'h' : t.unit} height={height} goalDir={t.goalDir} dp={t.kind === 'sleep' ? 1 : 0} label={label} />
}

/** Headline numbers for a metric over a range. */
export function metricStats(doc, metric, days, end) {
  const m = typeof metric === 'string' ? resolveMetric(doc, metric) : metric
  if (!m) return null
  const data = series(doc, m, days, end)
  const vals = data.map(d => d.value).filter(v => v != null)
  return { m, days: vals.length, avg: avg(vals), total: vals.reduce((s, x) => s + x, 0), last: vals[vals.length - 1] ?? null, first: vals[0] ?? null }
}

export function SummaryBlock({ doc, days, end }) {
  const s = summary(doc, days, end)
  return (
    <div class="stack" style={{ gap: '10px' }}>
      <div class="stats">
        <div class="stat"><div class="v num">{s.avgProtein == null ? '–' : Math.round(s.avgProtein)}<small>g</small></div><div class="l">Protein a day</div></div>
        <div class="stat"><div class="v num">{s.avgKcal == null ? '–' : Math.round(s.avgKcal)}<small>kcal</small></div><div class="l">Calories a day</div></div>
        <div class="stat"><div class="v num">{s.loggedDays}<small>/{s.days}</small></div><div class="l">Days logged</div></div>
        <div class="stat"><div class="v num">{s.proteinHitDays}<small>/{s.foodDays}</small></div><div class="l">Protein goal hit</div></div>
      </div>
      <ul style={{ margin: 0, paddingLeft: '18px', display: 'grid', gap: '4px' }} class="small">
        {s.lines.map(l => <li key={l}>{l}</li>)}
      </ul>
      {s.best && s.worst && s.best.date !== s.worst.date && (
        <div class="foot">Best day {shortDate(s.best.date)} ({s.best.score}/100) · hardest {shortDate(s.worst.date)} ({s.worst.score}/100)</div>
      )}
    </div>
  )
}

export { fmtNum }
