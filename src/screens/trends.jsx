import { useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { MetricChart, metricStats } from '../ui/metric-chart.jsx'
import { summary, streaks, monthCells, dayScore } from '../lib/stats.js'
import { findTracker, fmtNum } from '../lib/model.js'
import { addDays, monthName, shortDate, weekdayShort, lastDays } from '../lib/dates.js'
import { cv } from '../ui/charts.jsx'

export function Trends() {
  const app = useApp()
  const { doc, today } = app
  const [days, setDays] = useState(14)
  const s = summary(doc, days, today)
  const st = streaks(doc, today)
  const has = name => { const t = findTracker(doc, name); return t && metricStats(doc, t.name, days, today)?.days > 0 ? t : null }
  const cig = has('cigarettes'), caf = has('caffeine'), weight = has('weight'), sleep = has('sleep'), workout = has('workout'), water = has('water')
  const special = new Set(['food', 'cigarettes', 'caffeine', 'weight', 'sleep', 'workout', 'water'].map(n => findTracker(doc, n)?.id).filter(Boolean))
  const others = doc.trackers.filter(t => !special.has(t.id) && metricStats(doc, t.name, days, today)?.days > 0)
  const head = (title, color, extra) => (
    <div class="card-head"><h2><span class="dot" style={{ display: 'inline-block', background: cv(color), marginRight: '8px', verticalAlign: 'middle' }} />{title}</h2><span class="muted small">{extra}</span></div>
  )
  const avgOf = (name, dp = 0, unit = '') => { const m = metricStats(doc, name, days, today); return m && m.avg != null ? `avg ${fmtNum(m.avg, dp)}${unit}` : '' }

  return (
    <div class="screen">
      <header class="screen-head"><div><h1>Trends</h1><div class="sub">{shortDate(addDays(today, -days + 1))} – {shortDate(today)}</div></div></header>
      <div class="seg" role="radiogroup" aria-label="Range" style={{ marginBottom: '14px' }}>
        {[14, 30, 90].map(n => <button key={n} role="radio" aria-checked={days === n} class={days === n ? 'on' : ''} onClick={() => setDays(n)}>{n} days</button>)}
      </div>
      <div class="stack">
        <div class="stats">
          <div class="stat"><div class="v num">{st.logging}<small>days</small></div><div class="l">Logging streak · best {st.bestLogging}</div></div>
          <div class="stat"><div class="v num">{st.protein}<small>days</small></div><div class="l">Protein streak · best {st.bestProtein}</div></div>
          <div class="stat"><div class="v num">{s.avgProtein == null ? '–' : Math.round(s.avgProtein)}<small>g</small></div><div class="l">Protein a day · goal hit {s.proteinHitDays}/{s.foodDays}</div></div>
          <div class="stat"><div class="v num">{s.avgKcal == null ? '–' : Math.round(s.avgKcal)}<small>kcal</small></div><div class="l">Calories a day · target {s.avgKcalTarget ? Math.round(s.avgKcalTarget) : '–'}</div></div>
        </div>
        <section class="card">{head('Protein vs target', 'methi', avgOf('protein', 0, ' g'))}<MetricChart doc={doc} metric="protein" days={days} end={today} />
          <div class="legend"><span><i style={{ background: 'var(--methi)' }} />Protein</span><span><i style={{ borderTop: '2px dashed var(--ink)', height: 0, opacity: .6 }} />Daily target</span><span><i style={{ background: 'var(--methi)', opacity: .45 }} />Below 90% of target</span></div></section>
        <section class="card">{head('Calories vs target', 'haldi', avgOf('kcal', 0, ' kcal'))}<MetricChart doc={doc} metric="kcal" days={days} end={today} />
          <div class="legend"><span><i style={{ background: 'var(--haldi)' }} />Calories</span><span><i style={{ borderTop: '2px dashed var(--ink)', height: 0, opacity: .6 }} />Daily target</span><span><i style={{ background: 'var(--haldi)', opacity: .45 }} />Over target</span></div></section>
        {weight && <section class="card">{head('Weight', weight.color, (() => { const m = metricStats(doc, weight.name, days, today); return m.days > 1 ? `${m.last - m.first > 0 ? '+' : ''}${fmtNum(m.last - m.first)} kg` : '' })())}<MetricChart doc={doc} metric={weight.name} days={days} end={today} /></section>}
        {(cig || caf) && (
          <section class="card">
            {cig && <>{head('Cigarettes', cig.color, avgOf(cig.name, 1, ' a day'))}<MetricChart doc={doc} metric={cig.name} days={days} end={today} height={130} /></>}
            {caf && <div style={{ marginTop: cig ? '14px' : 0 }}>{head('Caffeine', caf.color, avgOf(caf.name, 0, ' mg'))}<MetricChart doc={doc} metric={caf.name} days={days} end={today} height={110} /></div>}
          </section>
        )}
        {sleep && <section class="card">{head('Sleep', sleep.color, avgOf(sleep.name, 1, ' h'))}<MetricChart doc={doc} metric={sleep.name} days={days} end={today} height={130} /></section>}
        {workout && <section class="card">{head('Workouts', workout.color, '')}<MetricChart doc={doc} metric={workout.name} days={days} end={today} /></section>}
        {water && <section class="card">{head('Water', water.color, avgOf(water.name, 0, ' ml'))}<MetricChart doc={doc} metric={water.name} days={days} end={today} height={120} /></section>}
        {others.map(t => <section class="card" key={t.id}>{head(t.name, t.color, avgOf(t.name, 1, t.unit ? ' ' + t.unit : ''))}<MetricChart doc={doc} metric={t.name} days={days} end={today} height={120} /></section>)}
        <MonthCalendar />
        <BestWorst days={days} />
      </div>
    </div>
  )
}

function MonthCalendar() {
  const app = useApp()
  const { doc, today } = app
  const [month, setMonth] = useState(today.slice(0, 8) + '01')
  const cells = monthCells(doc, month, today)
  const lead = (new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).getDay() + 6) % 7
  const shift = n => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`) }
  const count = k => cells.filter(c => c.state === k).length
  return (
    <section class="card" aria-label="Month calendar">
      <div class="card-head">
        <button class="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><Icon name="left" /></button>
        <h2>{monthName(month)}</h2>
        <button class="icon-btn" onClick={() => shift(1)} disabled={month >= today.slice(0, 8) + '01'} aria-label="Next month"><Icon name="right" /></button>
      </div>
      <div class="cal">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} class="wd" aria-hidden="true">{d}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={'b' + i} />)}
        {cells.map(c => (
          <button key={c.date} class={`c ${c.state}${c.date === today ? ' today' : ''}`} disabled={c.state === 'future'}
            aria-label={`${shortDate(c.date)}: ${c.state.replace('_', ' ')}${c.score != null ? `, score ${c.score}` : ''}`}
            onClick={() => { app.setDate(c.date); app.setTab('today') }}>{Number(c.date.slice(8))}</button>
        ))}
      </div>
      <div class="legend" style={{ marginTop: '10px' }}>
        <span><i style={{ background: 'var(--methi)', height: '10px', width: '10px' }} />Closed {count('closed')}</span>
        <span><i style={{ background: 'var(--cal-logged)', height: '10px', width: '10px' }} />Logged {count('logged')}</span>
        <span><i style={{ border: '1.5px dashed var(--muted)', height: '10px', width: '10px' }} />Not logged {count('not_logged')}</span>
        <span><i style={{ background: 'var(--track)', height: '10px', width: '10px' }} />Empty {count('empty')}</span>
      </div>
    </section>
  )
}

function BestWorst({ days }) {
  const app = useApp()
  const { doc, today } = app
  const scored = lastDays(today, days).filter(d => d !== today).map(d => ({ d, s: dayScore(doc, d) })).filter(x => x.s != null).sort((a, b) => b.s - a.s)
  if (scored.length < 2) return null
  const row = x => (
    <button class="list-row" key={x.d} onClick={() => { app.setDate(x.d); app.setTab('today') }}>
      <span style={{ width: '90px' }}>{weekdayShort(x.d)} {shortDate(x.d)}</span>
      <span style={{ flex: 1 }}><div class="bar"><i style={{ width: `${x.s}%`, background: x.s >= 75 ? 'var(--methi)' : x.s >= 50 ? 'var(--haldi)' : 'var(--chili)' }} /></div></span>
      <b class="num" style={{ width: '36px', textAlign: 'right' }}>{x.s}</b>
    </button>
  )
  return (
    <section class="card">
      <div class="card-head"><h2>Best & hardest days</h2><span class="foot">Score: protein reached, calories near target</span></div>
      <div class="list">{scored.slice(0, 3).map(row)}</div>
      <div class="slot-head">Hardest</div>
      <div class="list">{scored.slice(-3).reverse().map(row)}</div>
    </section>
  )
}
