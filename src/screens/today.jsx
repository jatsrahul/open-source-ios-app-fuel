import { useRef, useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { Plate, cv } from '../ui/charts.jsx'
import { Sheet } from '../ui/sheet.jsx'
import { activeTrackers, dayGet, foodTotals, dayValue, fmtNum, fmtValue, hasData, findTracker } from '../lib/model.js'
import { addDays, friendlyDay, lastDays, shortDate, weekdayLong, weekdayShort, timeKey, parseIso, hhmm } from '../lib/dates.js'
import { targetsForDay, latestWeight } from '../lib/targets.js'
import { todayNotes } from '../lib/stats.js'
import { MACROS } from '../lib/foods.js'
import { SLOT_ENUM } from '../lib/tools-def.js'
import { coreName } from '../lib/foods.js'

export function Today() {
  const app = useApp()
  const { doc, date, today, setDate } = app
  const day = dayGet(doc, date)
  const totals = foodTotals(day)
  const tg = targetsForDay(doc, date)
  const touch = useRef(null)
  const go = n => { const d = addDays(date, n); if (d <= today) setDate(d) }

  const trackers = activeTrackers(doc, date).filter(t => t.kind !== 'food')
  const full = new Date(parseIso(date))
  return (
    <div class="screen"
      onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
      onTouchEnd={e => {
        const s = touch.current; touch.current = null
        if (!s || e.target.closest('.chips, input, select, textarea, .no-swipe')) return
        const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y
        if (Math.abs(dx) > 70 && Math.abs(dy) < 45) go(dx > 0 ? -1 : 1)
      }}>
      <header class="screen-head">
        <div>
          <h1>{friendlyDay(date, today)}</h1>
          <div class="sub">{weekdayLong(date)}, {full.getDate()} {full.toLocaleString('en-GB', { month: 'long' })} · {tg.training ? (tg.legDay ? 'Leg day' : 'Training day') : 'Rest day'}</div>
        </div>
        <div class="row" style={{ gap: '6px' }}>
          <button class="icon-btn" onClick={() => go(-1)} aria-label="Previous day"><Icon name="left" /></button>
          <button class="icon-btn" onClick={() => go(1)} disabled={date >= today} aria-label="Next day" style={{ opacity: date >= today ? 0.35 : 1 }}><Icon name="right" /></button>
        </div>
      </header>
      <WeekStrip />
      <div class="stack" style={{ marginTop: '12px' }}>
        <section class="card plate-card" aria-label="Today's plate">
          <Plate totals={totals} targets={tg} />
          <div class="plate-legend">
            {[['kcal', 'Calories', 'haldi', ''], ['carbs', 'Carbs', 'steel', 'g'], ['fat', 'Fat', 'toor', 'g'], ['fibre', 'Fibre', 'leaf', 'g']].map(([k, l, c, u]) => (
              <div key={k}>
                <div class="v num">{Math.round(totals[k])}<span class="muted" style={{ fontSize: '.8rem' }}>/{tg[k]}{u}</span></div>
                <div class="l"><span class="dot" style={{ display: 'inline-block', background: cv(c), width: '8px', height: '8px', marginRight: '4px' }} />{l}</div>
              </div>
            ))}
          </div>
        </section>
        <Notes />
        {trackers.length > 0 && (
          <div class="trackers-grid">
            {trackers.map(t => <TrackerCard key={t.id} t={t} />)}
          </div>
        )}
        <Timeline />
        <DayState />
      </div>
    </div>
  )
}

function WeekStrip() {
  const { doc, date, today, setDate } = useApp()
  let end = addDays(date, 3)
  if (end > today) end = today
  const days = lastDays(end, 7)
  return (
    <div class="week no-swipe" role="tablist" aria-label="Choose a day">
      {days.map(d => {
        const day = dayGet(doc, d)
        const st = day?.state
        const mark = st === 'closed' ? 'var(--methi)' : st === 'not_logged' ? 'var(--muted)' : hasData(day) ? 'var(--haldi)' : 'transparent'
        return (
          <button key={d} role="tab" aria-selected={d === date} class={d === date ? 'on' : ''} onClick={() => setDate(d)} aria-label={`${weekdayLong(d)} ${shortDate(d)}`}>
            <span class="small">{weekdayShort(d).slice(0, 2)}</span>
            <span class="d">{Number(d.slice(8))}</span>
            <span class="mark" style={{ background: d === date ? 'transparent' : mark }} />
          </button>
        )
      })}
    </div>
  )
}

function Notes() {
  const { doc, date, today } = useApp()
  const notes = todayNotes(doc, date, today)
  const icon = { good: 'good', warn: 'warn', info: 'info' }
  const color = { good: 'var(--good)', warn: 'var(--warn)', info: 'var(--steel)' }
  return (
    <section class="card" aria-label="How today is going">
      <h2>{date === today ? 'How today is going' : 'How the day went'}</h2>
      <div class="notes">
        {notes.map((n, i) => (
          <div class="note" key={i}><span class="ic" style={{ color: color[n.tone] }}><Icon name={icon[n.tone]} size={18} label={n.tone === 'warn' ? 'Heads up' : n.tone === 'good' ? 'Good' : 'Note'} /></span><span>{n.text}</span></div>
        ))}
      </div>
    </section>
  )
}

function TrackerCard({ t }) {
  const app = useApp()
  const { doc, date, commit } = app
  const v = dayValue(doc, t, date)
  const log = args => commit([{ name: 'log_tracker', args: { tracker: t.name, date, ...args } }], { via: 'tap' })
  const removeLast = () => commit([{ name: 'delete_entry', args: { target: t.name, date } }], { via: 'tap' })
  const color = cv(t.color)
  const head = (
    <button class="tname" onClick={() => { app.setTab('trackers'); app.setFocus(t.name) }} aria-label={`${t.name} details`}>
      <span class="dot" style={{ background: color }} />{t.name}
    </button>
  )
  const progress = t.goal && v != null ? (
    <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax={t.goal} aria-valuenow={v}><i style={{ width: `${Math.min(100, (v / t.goal) * 100)}%`, background: t.goalDir === 'max' && v > t.goal ? 'var(--bad)' : color }} /></div>
  ) : t.goal ? <div class="bar"><i style={{ width: 0 }} /></div> : null

  if (t.kind === 'workout') {
    const e = (dayGet(doc, date)?.entries || []).filter(x => x.t === t.id).pop()
    return (
      <div class="card tcard wide">
        <div class="row">{head}<span class="spacer" />{e?.type && <span class="badge">{e.type}</span>}</div>
        <div class="seg" role="radiogroup" aria-label="Workout">
          {['done', 'partial', 'skipped'].map(s => (
            <button key={s} role="radio" aria-checked={e?.status === s} class={e?.status === s ? 'on' : ''}
              onClick={() => commit([{ name: 'log_workout', args: { status: s, date, ...(e?.type ? { type: e.type } : {}) } }], { via: 'tap' })}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
      </div>
    )
  }
  if (t.kind === 'check' && t.items.length) {
    const on = new Set((dayGet(doc, date)?.entries || []).filter(x => x.t === t.id).map(x => x.item))
    return (
      <div class="card tcard wide">
        <div class="row">{head}<span class="spacer" /><span class="muted small">{on.size}/{t.items.length}</span></div>
        <div class="chips">
          {t.items.map(it => (
            <button key={it} class={'chip' + (on.has(it) ? ' on' : '')} aria-pressed={on.has(it)}
              onClick={() => on.has(it)
                ? app.mutate(d => { const dd = d.days[date]; dd.entries = dd.entries.filter(x => !(x.t === t.id && x.item === it)) }, `Unticked ${it}`)
                : log({ variant: it })}>
              {on.has(it) && <Icon name="check" size={16} />}{it}
            </button>
          ))}
        </div>
      </div>
    )
  }
  let value = fmtValue(t, v)
  let unit = ''
  if (t.kind === 'amount' || t.kind === 'count' || t.kind === 'duration') {
    value = v == null ? '0' : fmtNum(v, t.unit === 'kg' ? 1 : 0)
    unit = t.unit
  }
  if (t.agg === 'last' && v == null) {
    const lw = t.id === 'weight' ? latestWeight(doc, date) : null
    value = lw ? fmtNum(lw) : '–'
  }
  if (t.kind === 'sleep') { value = v == null ? '–' : fmtNum(v); unit = 'h' }
  if (t.kind === 'check') { value = v ? 'Done' : '–' }
  if (t.kind === 'note') { value = v ? `${v} note${v > 1 ? 's' : ''}` : '–' }

  let acts, minus = null
  if (t.agg === 'last') acts = <button class="btn small primary" onClick={() => app.openSheet(<NumberSheet t={t} />)}>{v == null ? 'Log' : 'Change'}</button>
  else if (t.kind === 'sleep') acts = <button class="btn small primary" onClick={() => app.openSheet(<SleepSheet t={t} />)}>{v == null ? 'Log sleep' : 'Change'}</button>
  else if (t.kind === 'note') acts = <button class="btn small primary" onClick={() => app.openSheet(<NoteSheet t={t} />)}>Add note</button>
  else if (t.kind === 'amount' && !t.presets.length && !t.variants.length) {
    minus = v != null && <button class="icon-btn mini" onClick={removeLast} aria-label={`Remove last ${t.name}`}><Icon name="minus" size={18} /></button>
    acts = <button class="btn small primary" onClick={() => app.openSheet(<NumberSheet t={t} add />)}>Add</button>
  }
  else if (t.kind === 'check') acts = <button class="btn small primary" onClick={() => (v ? removeLast() : log({}))}>{v ? 'Undo' : 'Mark done'}</button>
  else {
    const btns = t.variants.length
      ? t.variants.map(vv => ({ label: `+ ${vv.name}`, args: { amount: t.step || 1, variant: vv.id } }))
      : t.presets.length
        ? t.presets.slice(0, 3).map(p => ({ label: t.unit === 'ml' ? `+${p.amount}` : `${p.name}`, args: t.unit === 'ml' ? { amount: p.amount } : { variant: p.name }, aria: `Add ${p.name} ${p.amount} ${t.unit}` }))
        : [{ label: `+${fmtNum(t.step || 1)}`, args: { amount: t.step || 1 } }]
    minus = v != null && <button class="icon-btn mini" onClick={removeLast} aria-label={`Remove last ${t.name}`}><Icon name="minus" size={18} /></button>
    acts = btns.slice(0, 2).map(b => <button key={b.label} class="btn small" style={{ background: 'var(--acc-soft)', color: 'var(--ink)' }} onClick={() => log(b.args)} aria-label={b.aria}>{b.label}</button>)
  }
  const parts = t.variants.length > 1 && v != null
    ? t.variants.map(vv => `${dayValue(doc, t, date, vv.id) || 0} ${vv.name.toLowerCase()}`).join(' · ') : null
  const goalText = t.goal ? `${t.goalDir === 'max' ? 'limit' : 'goal'} ${fmtNum(t.goal)}${t.unit ? ' ' + t.unit : ''}` : null
  return (
    <div class="card tcard">
      <div class="top">{head}{minus}</div>
      <div class="tval num">{value}{unit && <small>{unit}</small>}</div>
      {(parts || goalText) && <div class="foot" style={{ marginTop: '-6px' }}>{parts || goalText}</div>}
      {progress}
      <div class="acts">{acts}</div>
    </div>
  )
}

export function NumberSheet({ t, add }) {
  const app = useApp()
  const [val, setVal] = useState(add ? '' : String(dayValue(app.doc, t, app.date) ?? latestWeight(app.doc, app.date) ?? ''))
  const save = () => {
    const n = Number(String(val).replace(',', '.'))
    if (!Number.isFinite(n) || n <= 0) return
    const a = t.id === 'weight' ? { name: 'log_weight', args: { kg: n, date: app.date } } : { name: 'log_tracker', args: { tracker: t.name, amount: n, date: app.date } }
    const { results } = app.commit([a], { via: 'tap' })
    if (results[0]?.ok) app.closeSheet()
  }
  return (
    <Sheet title={t.name} onClose={app.closeSheet}>
      <form class="stack" onSubmit={e => { e.preventDefault(); save() }}>
        <label class="field"><span>{add ? 'Add to ' : ''}{t.name}{t.unit ? ` (${t.unit})` : ''} · {friendlyDay(app.date, app.today)}</span>
          <input class="input num" style={{ fontSize: '1.6rem', textAlign: 'center' }} inputMode="decimal" value={val} onInput={e => setVal(e.currentTarget.value)} autoFocus /></label>
        <button class="btn primary block" type="submit">{add ? 'Add' : 'Save'}</button>
      </form>
    </Sheet>
  )
}

function SleepSheet({ t }) {
  const app = useApp()
  const e = (dayGet(app.doc, app.date)?.entries || []).filter(x => x.t === t.id).pop()
  const [bed, setBed] = useState(e?.bed || '23:30')
  const [wake, setWake] = useState(e?.wake || '07:00')
  const save = () => { const { results } = app.commit([{ name: 'log_sleep', args: { bed, wake, date: app.date } }], { via: 'tap' }); if (results[0]?.ok) app.closeSheet() }
  return (
    <Sheet title="Sleep" onClose={app.closeSheet}>
      <div class="stack">
        <div class="grid2">
          <label class="field"><span>Went to bed</span><input class="input" type="time" value={bed} onInput={x => setBed(x.currentTarget.value)} /></label>
          <label class="field"><span>Woke up</span><input class="input" type="time" value={wake} onInput={x => setWake(x.currentTarget.value)} /></label>
        </div>
        <button class="btn primary block" onClick={save}>Save</button>
      </div>
    </Sheet>
  )
}

function NoteSheet({ t }) {
  const app = useApp()
  const [note, setNote] = useState('')
  const save = () => { if (!note.trim()) return; const { results } = app.commit([{ name: 'log_tracker', args: { tracker: t.name, note: note.trim(), date: app.date } }], { via: 'tap' }); if (results[0]?.ok) app.closeSheet() }
  return (
    <Sheet title={t.name} onClose={app.closeSheet}>
      <div class="stack">
        <textarea class="input" rows={4} value={note} onInput={e => setNote(e.currentTarget.value)} aria-label="Note" autoFocus />
        <button class="btn primary block" onClick={save}>Add note</button>
      </div>
    </Sheet>
  )
}

function Timeline() {
  const app = useApp()
  const { doc, date } = app
  const day = dayGet(doc, date)
  const start = doc.profile.dayStartHour ?? 4
  if (!day || !hasData(day)) return null
  const byId = Object.fromEntries(doc.trackers.map(t => [t.id, t]))
  const rows = [
    ...day.food.map(f => ({ kind: 'food', at: f.at, f })),
    ...day.entries.filter(e => !e.link).map(e => ({ kind: 'entry', at: e.at, e, t: byId[e.t] }))
  ].sort((a, b) => timeKey(a.at, start) - timeKey(b.at, start))
  return (
    <section class="card timeline" aria-label="Timeline">
      <div class="card-head"><h2>Timeline</h2><span class="muted small">{day.food.length} food · {day.entries.length} other</span></div>
      <div class="list">
        {rows.map(r => r.kind === 'food' ? (
          <button class="list-row" key={r.f.id} onClick={() => app.openSheet(<FoodEntrySheet id={r.f.id} />)}>
            <span class="t">{r.at || '—'}</span>
            <span class="main">
              <span class="n">{r.f.qty !== 1 ? `${fmtNum(r.f.qty)} × ` : ''}{r.f.name}</span>
              <span class="foot">{r.f.slot || 'Food'}{r.f.serving ? ` · ${r.f.serving}` : ''}</span>
            </span>
            <span class="r">
              {r.f.estimate ? <span class="badge warn">estimate — tap to fix</span>
                : <><b class="num">{Math.round(r.f.kcal || 0)}</b> kcal<div class="foot">{fmtNum(r.f.protein || 0)} g protein</div></>}
            </span>
          </button>
        ) : (
          <button class="list-row" key={r.e.id} onClick={() => app.openSheet(<EntrySheet id={r.e.id} />)}>
            <span class="t">{r.at || '—'}</span>
            <span class="main"><span class="n"><span class="dot" style={{ display: 'inline-block', background: cv(r.t?.color), marginRight: '8px' }} />{r.t?.name || 'Entry'}</span>
              {r.e.note && <span class="foot">“{r.e.note}”</span>}</span>
            <span class="r">{entryText(r.t, r.e)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

function entryText(t, e) {
  if (!t) return ''
  if (t.kind === 'sleep') return `${fmtNum(e.hours)} h`
  if (t.kind === 'workout') return [e.status, e.type, e.minutes ? `${e.minutes} min` : ''].filter(Boolean).join(' · ')
  if (t.kind === 'check') return e.item || 'Done'
  if (t.kind === 'note') return ''
  const v = e.variant ? (t.variants.find(x => x.id === e.variant)?.name || e.variant) : ''
  return `${fmtNum(e.amount)}${t.unit ? ' ' + t.unit : ''}${v ? ' · ' + v.toLowerCase() : ''}`
}

export function FoodEntrySheet({ id }) {
  const app = useApp()
  const day = dayGet(app.doc, app.date)
  const f = day?.food.find(x => x.id === id)
  const [form, setForm] = useState(() => ({ ...f }))
  if (!f) return null
  const set = (k, v) => setForm({ ...form, [k]: v })
  const save = () => app.mutate(d => {
    const dd = d.days[app.date]
    const i = dd.food.findIndex(x => x.id === id)
    const n = { ...dd.food[i], name: form.name.trim() || f.name, qty: Number(form.qty) || 1, slot: form.slot, at: form.at || null }
    let fixed = false
    for (const m of MACROS) { const v = form[m] === '' || form[m] == null ? null : Number(form[m]); if (v !== f[m]) fixed = true; n[m] = v }
    if (fixed && n.kcal != null) n.estimate = false
    dd.food[i] = n
    const key = coreName(n.name)
    if (fixed && n.kcal != null) {
      const mem = d.foods[key] || { key, name: n.name, aliases: [], count: 1, hours: Array(24).fill(0), slots: {}, lastUsed: app.date }
      for (const m of MACROS) mem[m] = n[m] == null ? null : Math.round((n[m] / (n.qty || 1)) * 10) / 10
      mem.estimate = false
      d.foods[key] = mem
    }
    app.closeSheet()
  }, `Saved ${form.name}`)
  const del = () => app.mutate(d => {
    const dd = d.days[app.date]
    dd.food = dd.food.filter(x => x.id !== id)
    dd.entries = dd.entries.filter(e => e.link !== id)
    app.closeSheet()
  }, `Removed ${f.name}`)
  const inp = (k, label) => (
    <label class="field" key={k}><span>{label}</span><input class="input num" inputMode="decimal" value={form[k] ?? ''} onInput={e => set(k, e.currentTarget.value)} /></label>
  )
  return (
    <Sheet title={f.estimate ? 'Fix this food' : 'Food'} onClose={app.closeSheet}>
      <div class="stack">
        {f.estimate && <div class="small" style={{ color: 'var(--warn)' }}>This food was not in your foods or the database, so its numbers are a guess. Enter them from the pack or your recipe; Fuel will remember them.</div>}
        <label class="field"><span>Name</span><input class="input" value={form.name} onInput={e => set('name', e.currentTarget.value)} /></label>
        <div class="grid3">{inp('qty', 'Servings')}{inp('kcal', 'kcal')}{inp('protein', 'Protein g')}</div>
        <div class="grid3">{inp('carbs', 'Carbs g')}{inp('fat', 'Fat g')}{inp('fibre', 'Fibre g')}</div>
        <div class="grid2">
          <label class="field"><span>Meal</span><select class="input" value={form.slot || ''} onChange={e => set('slot', e.currentTarget.value)}><option value="">—</option>{SLOT_ENUM.map(s => <option key={s}>{s}</option>)}</select></label>
          <label class="field"><span>Time</span><input class="input" type="time" value={form.at || ''} onInput={e => set('at', e.currentTarget.value)} /></label>
        </div>
        <div class="foot">Numbers are for the whole entry ({fmtNum(Number(form.qty) || 1)} serving{Number(form.qty) === 1 ? '' : 's'}).</div>
        <div class="row"><button class="btn primary" onClick={save}>Save</button><span class="spacer" /><button class="btn danger" onClick={del}><Icon name="trash" size={18} />Delete</button></div>
      </div>
    </Sheet>
  )
}

function EntrySheet({ id }) {
  const app = useApp()
  const e = dayGet(app.doc, app.date)?.entries.find(x => x.id === id)
  const t = e && app.doc.trackers.find(x => x.id === e.t)
  const [amount, setAmount] = useState(e?.amount ?? '')
  const [note, setNote] = useState(e?.note ?? '')
  const [at, setAt] = useState(e?.at ?? '')
  if (!e || !t) return null
  const numeric = ['count', 'amount', 'duration'].includes(t.kind)
  const save = () => app.mutate(d => {
    const x = d.days[app.date].entries.find(y => y.id === id)
    if (numeric && Number.isFinite(Number(amount))) x.amount = Number(amount)
    if (note.trim()) x.note = note.trim(); else delete x.note
    x.at = at || null
    app.closeSheet()
  }, `Saved ${t.name}`)
  const del = () => app.mutate(d => { const dd = d.days[app.date]; dd.entries = dd.entries.filter(y => y.id !== id); app.closeSheet() }, `Removed ${t.name} entry`)
  return (
    <Sheet title={t.name} onClose={app.closeSheet}>
      <div class="stack">
        <div class="muted">{entryText(t, e)}</div>
        {numeric && <label class="field"><span>Amount{t.unit ? ` (${t.unit})` : ''}</span><input class="input num" inputMode="decimal" value={amount} onInput={x => setAmount(x.currentTarget.value)} /></label>}
        <label class="field"><span>Note</span><input class="input" value={note} onInput={x => setNote(x.currentTarget.value)} /></label>
        <label class="field"><span>Time</span><input class="input" type="time" value={at || ''} onInput={x => setAt(x.currentTarget.value)} /></label>
        <div class="row"><button class="btn primary" onClick={save}>Save</button><span class="spacer" /><button class="btn danger" onClick={del}><Icon name="trash" size={18} />Delete</button></div>
      </div>
    </Sheet>
  )
}

function DayState() {
  const { doc, date, commit } = useApp()
  const st = dayGet(doc, date)?.state || 'open'
  return (
    <section class="card" aria-label="Day state">
      <div class="card-head"><h2>Day</h2><span class="foot">Closed days count as complete; not-logged days are left out of averages.</span></div>
      <div class="seg" role="radiogroup">
        {[['open', 'Open'], ['closed', 'Closed'], ['not_logged', 'Not logged']].map(([k, l]) => (
          <button key={k} role="radio" aria-checked={st === k} class={st === k ? 'on' : ''} onClick={() => st !== k && commit([{ name: 'mark_day', args: { state: k, date } }], { via: 'tap' })}>{l}</button>
        ))}
      </div>
    </section>
  )
}

export { findTracker, hhmm }
