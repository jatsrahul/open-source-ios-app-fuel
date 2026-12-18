import { useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { Sheet } from '../ui/sheet.jsx'
import { Spark, cv } from '../ui/charts.jsx'
import { MetricChart, metricStats } from '../ui/metric-chart.jsx'
import { startTracker, findTracker, isRunning, trackerStart, trackerEnd, dayValue, fmtValue, fmtNum, KINDS, COLORS, normName, TEMPLATES } from '../lib/model.js'
import { lastDays, shortDate, addDays } from '../lib/dates.js'

const KIND_LABEL = { count: 'Count', amount: 'Amount', check: 'Yes / checklist', duration: 'Minutes', note: 'Notes', food: 'Food', sleep: 'Sleep', workout: 'Workout' }
const ICON = { food: 'plate', water: 'drop', weight: 'scale', sleep: 'moon', workout: 'dumbbell', supplements: 'pill', cigarettes: 'smoke', caffeine: 'cup' }

export function Trackers() {
  const app = useApp()
  const { doc, today } = app
  // the open tracker is the app's focus, so the chat knows which tracker is on screen
  const t = app.focus ? findTracker(doc, app.focus) : null
  if (t) return <TrackerDetail key={t.id} t={t} onBack={() => app.setFocus(null)} />
  const running = doc.trackers.filter(isRunning)
  const stopped = doc.trackers.filter(x => !isRunning(x))
  const row = x => {
    const vals = lastDays(today, 14).map(d => dayValue(doc, x, d))
    return (
      <button class="list-row" key={x.id} onClick={() => app.setFocus(x.name)}>
        <span class="icon-btn" style={{ background: cv(x.color), color: '#fff', width: '40px', height: '40px' }}><Icon name={ICON[x.template] || 'dot'} size={20} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <b>{x.name}</b>
          <div class="foot">{KIND_LABEL[x.kind]}{x.unit && x.kind !== 'food' ? ` · ${x.unit}` : ''} · {isRunning(x) ? `since ${shortDate(trackerStart(x))}` : `stopped after ${shortDate(trackerEnd(x))}`}</div>
        </span>
        <Spark values={vals} color={x.color} bars={x.agg !== 'last'} />
        <Icon name="right" size={18} />
      </button>
    )
  }
  return (
    <div class="screen">
      <header class="screen-head">
        <div><h1>Trackers</h1><div class="sub">Start or stop anything; past days never change.</div></div>
        <button class="icon-btn" style={{ background: 'var(--acc)', color: 'var(--on-acc)' }} onClick={() => app.openSheet(<NewTracker />)} aria-label="New tracker"><Icon name="plus" /></button>
      </header>
      <div class="stack">
        <section class="card"><div class="list">{running.map(row)}</div></section>
        {stopped.length > 0 && <><div class="section-title">Stopped</div><section class="card"><div class="list">{stopped.map(row)}</div></section></>}
        <div class="foot" style={{ textAlign: 'center' }}>Tip: say “start tracking steps from today” or “stop tracking caffeine” in chat.</div>
      </div>
    </div>
  )
}

function TrackerDetail({ t, onBack }) {
  const app = useApp()
  const { doc, today } = app
  const [days, setDays] = useState(30)
  const st = metricStats(doc, t.kind === 'food' ? 'kcal' : t.name, days, today)
  const history = lastDays(today, 60).reverse().map(d => ({ d, v: dayValue(doc, t, d) })).filter(x => x.v != null)
  return (
    <div class="screen">
      <header class="screen-head">
        <div class="row" style={{ alignItems: 'center' }}>
          <button class="icon-btn" onClick={onBack} aria-label="Back to trackers"><Icon name="left" /></button>
          <div><h1>{t.name}</h1><div class="sub">{isRunning(t) ? `Tracking since ${shortDate(trackerStart(t))}` : `Stopped after ${shortDate(trackerEnd(t))} · history kept`}</div></div>
        </div>
      </header>
      <div class="stack">
        <div class="seg" role="radiogroup" aria-label="Range">
          {[14, 30, 90].map(n => <button key={n} role="radio" aria-checked={days === n} class={days === n ? 'on' : ''} onClick={() => setDays(n)}>{n} days</button>)}
        </div>
        <section class="card">
          <MetricChart doc={doc} metric={t.kind === 'food' ? 'kcal' : t.name} days={days} end={today} />
        </section>
        {st && st.days > 0 && (
          <div class="stats">
            <div class="stat"><div class="v num">{fmtNum(st.avg, 1)}</div><div class="l">Average a day{t.unit ? ` (${t.kind === 'food' ? 'kcal' : t.unit})` : ''}</div></div>
            <div class="stat"><div class="v num">{st.days}<small>/{days}</small></div><div class="l">Days with entries</div></div>
          </div>
        )}
        {t.kind !== 'food' && <TrackerSettings t={t} />}
        <section class="card">
          <h2>History</h2>
          {history.length ? <div class="list">{history.slice(0, 30).map(x => (
            <button class="list-row" key={x.d} onClick={() => { app.setDate(x.d); app.setTab('today') }}>
              <span style={{ flex: 1 }}>{shortDate(x.d)}</span><b class="num">{fmtValue(t, x.v)}</b>
            </button>
          ))}</div> : <div class="empty-state small">Nothing logged in the last 60 days.</div>}
        </section>
      </div>
    </div>
  )
}

function TrackerSettings({ t }) {
  const app = useApp()
  const [goal, setGoal] = useState(t.goal ?? '')
  const [dir, setDir] = useState(t.goalDir || 'min')
  const [unit, setUnit] = useState(t.unit || '')
  const [items, setItems] = useState((t.kind === 'check' ? t.items : t.variants.map(v => v.name)).join(', '))
  const [color, setColor] = useState(t.color)
  const save = () => app.mutate(d => {
    const x = d.trackers.find(y => y.id === t.id)
    x.goal = goal === '' ? null : Number(goal)
    x.goalDir = dir; x.unit = unit.trim(); x.color = color
    const list = items.split(',').map(s => s.trim()).filter(Boolean)
    if (t.kind === 'check') x.items = list
    else if (['count', 'amount', 'duration'].includes(t.kind)) {
      // keep ids of existing variants, so past entries keep their variant
      x.variants = list.map(n => x.variants.find(v => normName(v.name) === normName(n)) || { id: normName(n).replace(/ /g, '-'), name: n })
    }
  }, `Saved ${t.name}`)
  const stopStart = () => app.commit([{ name: isRunning(t) ? 'stop_tracker' : 'start_tracker', args: { name: t.name } }])
  return (
    <section class="card stack" style={{ gap: '10px' }}>
      <h2 style={{ margin: 0 }}>Settings</h2>
      {['count', 'amount', 'duration', 'sleep'].includes(t.kind) && (
        <div class="grid2">
          <label class="field"><span>Daily goal</span><input class="input num" inputMode="decimal" value={goal} onInput={e => setGoal(e.currentTarget.value)} placeholder="none" /></label>
          <label class="field"><span>Goal means</span><select class="input" value={dir} onChange={e => setDir(e.currentTarget.value)}><option value="min">At least</option><option value="max">At most</option></select></label>
        </div>
      )}
      {['count', 'amount', 'duration'].includes(t.kind) && <label class="field"><span>Unit</span><input class="input" value={unit} onInput={e => setUnit(e.currentTarget.value)} placeholder="e.g. ml, mg, steps" /></label>}
      {(t.kind === 'check' || ['count', 'amount', 'duration'].includes(t.kind)) && (
        <label class="field"><span>{t.kind === 'check' ? 'Checklist items' : 'Variants'} (comma separated)</span><input class="input" value={items} onInput={e => setItems(e.currentTarget.value)} placeholder={t.kind === 'check' ? 'B12, Vitamin D' : 'Regular, Small'} /></label>
      )}
      <div class="field"><span>Colour</span>
        <div class="chips">{COLORS.map(c => <button key={c} class="chip" aria-pressed={color === c} aria-label={c} onClick={() => setColor(c)} style={{ background: cv(c), borderColor: color === c ? 'var(--ink)' : 'transparent', borderWidth: '2px', width: '40px', padding: 0 }}>{color === c && <Icon name="check" size={16} style={{ color: '#fff' }} />}</button>)}</div>
      </div>
      <div class="row">
        <button class="btn primary" onClick={save}>Save</button>
        <span class="spacer" />
        <button class={'btn ' + (isRunning(t) ? 'danger' : '')} onClick={stopStart}>{isRunning(t) ? 'Stop tracking' : 'Start again today'}</button>
      </div>
      <div class="foot">Stopping keeps every past entry and chart. Starting again begins from today.</div>
    </section>
  )
}

function NewTracker() {
  const app = useApp()
  const [name, setName] = useState('')
  const [kind, setKind] = useState('count')
  const [unit, setUnit] = useState('')
  const [goal, setGoal] = useState('')
  const [dir, setDir] = useState('min')
  const [variants, setVariants] = useState('')
  const [from, setFrom] = useState(app.today)
  const templates = Object.entries(TEMPLATES).filter(([k]) => k !== 'food' && !findTracker(app.doc, TEMPLATES[k].name))
  const create = () => {
    if (!name.trim()) return
    const list = variants.split(',').map(s => s.trim()).filter(Boolean)
    app.mutate(d => {
      const t = startTracker(d, { name: name.trim(), kind, unit: unit.trim() || undefined, goal: goal !== '' ? Number(goal) : undefined, variants: kind !== 'check' ? list : [] }, from)
      t.goalDir = dir
      if (kind === 'check' && list.length) t.items = list
    }, `Tracking ${name.trim()} from ${from === app.today ? 'today' : shortDate(from)}`)
    app.closeSheet()
  }
  return (
    <Sheet title="New tracker" onClose={app.closeSheet}>
      <div class="stack">
        {templates.length > 0 && (
          <div class="field"><span>Quick start</span>
            <div class="chips">{templates.map(([k, tp]) => <button key={k} class="chip" onClick={() => { app.commit([{ name: 'start_tracker', args: { name: tp.name, from } }]); app.closeSheet() }}>{tp.name}</button>)}</div>
          </div>
        )}
        <label class="field"><span>Name</span><input class="input" value={name} onInput={e => setName(e.currentTarget.value)} placeholder="e.g. Steps, Pushups, Screen time" /></label>
        <div class="field"><span>Kind</span>
          <div class="chips">{KINDS.map(k => <button key={k} class={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}</div>
        </div>
        {['count', 'amount', 'duration'].includes(kind) && (
          <div class="grid3">
            <label class="field"><span>Unit</span><input class="input" value={unit} onInput={e => setUnit(e.currentTarget.value)} placeholder={kind === 'duration' ? 'min' : 'ml'} /></label>
            <label class="field"><span>Goal</span><input class="input num" inputMode="decimal" value={goal} onInput={e => setGoal(e.currentTarget.value)} placeholder="none" /></label>
            <label class="field"><span>Goal is</span><select class="input" value={dir} onChange={e => setDir(e.currentTarget.value)}><option value="min">At least</option><option value="max">At most</option></select></label>
          </div>
        )}
        {kind !== 'note' && kind !== 'duration' && <label class="field"><span>{kind === 'check' ? 'Checklist items (optional)' : 'Variants (optional)'}</span><input class="input" value={variants} onInput={e => setVariants(e.currentTarget.value)} placeholder={kind === 'check' ? 'Magnesium, Zinc' : 'Regular, Small'} /></label>}
        <label class="field"><span>Start from</span><input class="input" type="date" value={from} max={addDays(app.today, 30)} onInput={e => setFrom(e.currentTarget.value)} /></label>
        <button class="btn primary block" onClick={create} disabled={!name.trim()}>Start tracking</button>
      </div>
    </Sheet>
  )
}
