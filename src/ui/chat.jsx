// The conversation sheet: knows the screen and date, proposes changes as confirm cards
// (Apply / Edit / Cancel, then Undo), and answers questions with chart and summary cards.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useApp } from './ctx.js'
import { Sheet } from './sheet.jsx'
import { Icon } from './icons.jsx'
import { MetricChart, SummaryBlock } from './metric-chart.jsx'
import { chatTurn } from '../lib/chat.js'
import { previewActions, applyActions } from '../lib/actions.js'
import { TOOLS, READ_ONLY, SLOT_ENUM } from '../lib/tools-def.js'
import { validateAction } from '../lib/oss-ai-core.js'
import { rankFoods } from '../lib/foods.js'
import { OssAI } from '@oss/ai'
import { shortDate } from '../lib/dates.js'

let seq = 0
const mid = () => `m${Date.now().toString(36)}${seq++}`

export const engineName = ai => (ai.engine === 'apple' ? 'Apple Intelligence' : ai.engine === 'gguf' ? (ai.modelName || 'On-device model') : 'Quick commands only')

const ICON_FOR = { log_food: 'plate', log_tracker: 'plus', start_tracker: 'bolt', stop_tracker: 'close', edit_entry: 'edit', delete_entry: 'trash',
  remember_food: 'star', log_weight: 'scale', log_sleep: 'moon', log_workout: 'dumbbell', mark_day: 'calendar', set_goal: 'tag' }

export function ChatSheet({ onClose }) {
  const app = useApp()
  const { messages, setMessages, ai } = app
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const logRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => { const el = logRef.current?.parentElement; if (el) el.scrollTop = el.scrollHeight }, [messages, busy])
  useEffect(() => { setTimeout(() => inputRef.current && inputRef.current.focus(), 250) }, [])

  const push = (...ms) => setMessages(prev => [...prev, ...ms.map(m => ({ id: mid(), ...m }))])

  async function send(raw) {
    const msg = String(raw ?? text).trim()
    if (!msg || busy) return
    setText('')
    push({ role: 'user', text: msg })
    setBusy(true)
    try {
      const r = await chatTurn({ text: msg, doc: app.doc, ai: OssAI, status: ai, today: app.today, now: new Date(), context: app.context })
      const out = []
      if (r.unavailable) {
        out.push({ role: 'bot', text: r.reply }, { role: 'card', kind: 'ai-missing' })
      } else {
        const actions = app.withScreenDate(r.actions)
        const writes = actions.filter(a => !READ_ONLY.has(a.name))
        const reads = actions.filter(a => READ_ONLY.has(a.name))
        if (r.reply && (!writes.length || r.source !== 'quick')) out.push({ role: 'bot', text: r.reply, tag: r.source === 'ai' ? engineName(ai) : null })
        if (writes.length) out.push({ role: 'card', kind: 'confirm', actions: writes, userText: msg, source: r.source, state: 'pending' })
        for (const a of reads) {
          const res = applyActions(app.doc, [a], app.ctxFor()).results[0]
          if (res.ok) out.push({ role: 'card', kind: res.card.type, ...res.card })
          else out.push({ role: 'bot', text: res.error })
        }
        if (!actions.length && r.errors.length && !r.reply) out.push({ role: 'bot', text: r.errors[0] })
        if (!actions.length && !r.reply && !r.errors.length) out.push({ role: 'bot', text: 'I did not catch that. Try “2 rotis and dal” or “how was my week?”.' })
      }
      push(...out)
    } finally {
      setBusy(false)
    }
  }

  const update = (id, patch) => setMessages(prev => prev.map(m => (m.id === id ? { ...m, ...patch } : m)))

  const suggestions = useMemo(() => {
    const foods = rankFoods(app.doc, new Date(), app.today).slice(0, 5).map(f => f.name)
    const base = foods.length ? foods : ['Tea', '2 rotis and dal', 'Water 500 ml']
    return [...base, 'How was my week?', 'Show protein for 30 days']
  }, [app.doc, app.today])

  return (
    <Sheet title="Chat" onClose={onClose} tall label="Chat with Fuel"
      headExtra={<span class={'badge' + (ai.available ? ' good' : '')} title="AI engine">{ai.checking ? 'Checking AI…' : engineName(ai)}</span>}
      footer={
        <form class="composer" onSubmit={e => { e.preventDefault(); send() }}>
          <button type="button" class="icon-btn" onClick={() => { onClose(); app.openScan() }} aria-label="Scan a nutrition label"><Icon name="camera" /></button>
          <input ref={inputRef} class="input" value={text} onInput={e => setText(e.currentTarget.value)} placeholder="Log or ask anything" aria-label="Message" enterkeyhint="send" autocomplete="off" />
          <button type="submit" class="icon-btn" style={{ background: 'var(--acc)', color: 'var(--on-acc)' }} disabled={!text.trim() || busy} aria-label="Send"><Icon name="send" /></button>
        </form>
      }>
      <div class="chat-log" ref={logRef} aria-live="polite">
        <span class="ctx-chip">{app.context}</span>
        {!messages.length && (
          <div class="bubble bot">
            Tell me what you ate or did — “tea”, “2 rotis and dal”, “+1 small cigarette”, “slept 1:30 to 9” — or ask “how was my week?”. Every change is shown first and can be undone.
            {!ai.available && !ai.checking && <div class="foot" style={{ marginTop: '6px' }}>No AI on this iPhone yet: quick commands work; for free-form chat get the AI Engine app.</div>}
          </div>
        )}
        {messages.map(m => {
          if (m.role === 'user') return <div key={m.id} class="bubble user">{m.text}</div>
          if (m.role === 'bot') return <div key={m.id} class="bubble bot">{m.tag && <div class="tag"><Icon name="spark" size={12} />{m.tag}</div>}{m.text}</div>
          if (m.kind === 'confirm') return <ConfirmCard key={m.id} msg={m} update={p => update(m.id, p)} />
          if (m.kind === 'chart') return (
            <div key={m.id} class="card chat-card">
              <div class="card-head"><h3>{m.metric[0].toUpperCase() + m.metric.slice(1)} · {m.days} days</h3><Icon name="chart" /></div>
              <MetricChart doc={app.doc} metric={m.metric} days={m.days} end={app.today} height={140} />
            </div>
          )
          if (m.kind === 'summary') return (
            <div key={m.id} class="card chat-card">
              <div class="card-head"><h3>Last {m.days} days</h3><Icon name="trends" /></div>
              <SummaryBlock doc={app.doc} days={m.days} end={app.today} />
            </div>
          )
          if (m.kind === 'ai-missing') return <AiMissing key={m.id} />
          return null
        })}
        {busy && <div class="bubble bot" aria-label="Thinking"><span class="muted">Thinking…</span></div>}
      </div>
      <div class="chips scroll" style={{ marginTop: '8px' }} aria-label="Suggestions">
        {suggestions.map(s => <button key={s} class="chip" onClick={() => send(s)}>{s}</button>)}
      </div>
    </Sheet>
  )
}

export function AiMissing() {
  const app = useApp()
  return (
    <div class="card chat-card">
      <div class="row"><Icon name="spark" /><b>AI is not set up on this iPhone</b></div>
      <p class="small muted" style={{ margin: '8px 0 12px' }}>
        {app.ai.reason && app.ai.engine === 'none' && app.ai.appleState === 'appleIntelligenceNotEnabled'
          ? 'Apple Intelligence is turned off. Turn it on in Settings, or install the free AI Engine app.'
          : 'One free AI Engine app serves every app from this store; it uses Apple Intelligence when your iPhone has it, else one small model, downloaded once.'}
      </p>
      <div class="row wrap">
        <button class="btn primary" onClick={() => OssAI.openEngine()}>Get AI Engine</button>
        <button class="btn" onClick={() => app.refreshAi()}>Check again</button>
      </div>
      <p class="foot" style={{ marginTop: '10px' }}>Quick commands work without it: “tea”, “2 cigarettes”, “+1 small cigarette”, “water 500 ml”, “weight 74.6”, “slept 1:30 to 9”, “gym done”, “close day”, and any food you have logged before.</p>
    </div>
  )
}

function ConfirmCard({ msg, update }) {
  const app = useApp()
  const [editing, setEditing] = useState(false)
  const lines = useMemo(() => (msg.state === 'pending' ? previewActions(app.doc, msg.actions, app.ctxFor({ userText: msg.userText })) : null), [msg, app.doc])
  const ok = lines ? lines.filter(l => !l.error) : []

  const apply = () => {
    const valid = msg.actions.filter((_, i) => !lines[i].error)
    const { results, token } = app.commit(valid, { userText: msg.userText, via: msg.source === 'quick' ? 'quick' : 'chat', toast: false })
    update({ state: 'applied', results: results.filter(r => r.ok).map(r => ({ summary: r.summary, warn: r.warn })), token })
  }

  if (editing) {
    return <div class="card chat-card"><ActionEditor actions={msg.actions} onCancel={() => setEditing(false)}
      onSave={acts => { update({ actions: acts }); setEditing(false) }} /></div>
  }

  return (
    <div class="card chat-card confirm" role="group" aria-label="Proposed change">
      <div class="card-head">
        <span class="tag">{msg.source === 'quick' ? <><Icon name="bolt" size={12} />Quick command</> : <><Icon name="spark" size={12} />Proposed change</>}</span>
        {msg.state === 'applied' && <span class="badge good">Applied</span>}
        {msg.state === 'cancelled' && <span class="badge">Cancelled</span>}
        {msg.state === 'undone' && <span class="badge">Undone</span>}
      </div>
      {msg.state === 'pending' && lines.map((l, i) => (
        <div class="act" key={i}>
          <span class="ic"><Icon name={ICON_FOR[l.action.name] || 'dot'} size={18} /></span>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 700 }}>{l.text}</div>
            {l.items && l.items.length > 1 && (
              <div class="small" style={{ display: 'grid', gap: '2px', margin: '4px 0' }}>
                {l.items.map((it, n) => (
                  <div key={n} class="row" style={{ gap: '6px' }}>
                    <span style={{ flex: 1 }}>{it.qty !== 1 ? `${it.qty} × ` : ''}{it.name}</span>
                    {it.estimate ? <span class="badge warn">estimate</span> : <span class="muted num">{Math.round(it.kcal || 0)} kcal · {Math.round((it.protein || 0) * 10) / 10} g</span>}
                  </div>
                ))}
              </div>
            )}
            {l.preview && <div class="small muted">{l.preview}</div>}
            {l.warn && <div class="warn">{l.warn}</div>}
            {l.error && <div class="err">{l.error}</div>}
          </div>
        </div>
      ))}
      {msg.state !== 'pending' && (msg.results || []).map((r, i) => (
        <div class="act" key={i}>
          <span class="ic"><Icon name={msg.state === 'applied' ? 'check' : 'close'} size={18} /></span>
          <div style={{ flex: 1, textDecoration: msg.state === 'undone' ? 'line-through' : 'none' }} class={msg.state === 'undone' ? 'muted' : ''}>
            <div>{r.summary}</div>{r.warn && <div class="warn">{r.warn}</div>}
          </div>
        </div>
      ))}
      {msg.state === 'cancelled' && <div class="small muted">Nothing was changed.</div>}
      {msg.state === 'pending' && (
        <div class="row" style={{ marginTop: '10px' }}>
          <button class="btn primary" onClick={apply} disabled={!ok.length}>Apply</button>
          <button class="btn" onClick={() => setEditing(true)}>Edit</button>
          <span class="spacer" />
          <button class="btn ghost" onClick={() => update({ state: 'cancelled' })}>Cancel</button>
        </div>
      )}
      {msg.state === 'applied' && app.undo && app.undo.token === msg.token && (
        <div class="row" style={{ marginTop: '8px' }}>
          <button class="btn small" onClick={() => { app.doUndo(); update({ state: 'undone' }) }}><Icon name="undo" size={16} />Undo</button>
        </div>
      )}
    </div>
  )
}

const num = v => (v === '' || v == null ? undefined : Number(v))

/** Edit the proposed actions before applying. Foods get rows; other tools get one field per argument. */
export function ActionEditor({ actions, onSave, onCancel }) {
  const [acts, setActs] = useState(() => JSON.parse(JSON.stringify(actions)))
  const [errors, setErrors] = useState([])
  const setArg = (i, k, v) => setActs(a => a.map((x, j) => (j === i ? { ...x, args: { ...x.args, [k]: v } } : x)))
  const setItem = (i, n, k, v) => setActs(a => a.map((x, j) => (j === i ? { ...x, args: { ...x.args, items: x.args.items.map((it, m) => (m === n ? { ...it, [k]: v } : it)) } } : x)))
  const save = () => {
    const out = [], errs = []
    for (const a of acts) {
      const clean = { ...a, args: { ...a.args } }
      if (clean.args.items) clean.args.items = clean.args.items.filter(it => it.name && String(it.name).trim())
        .map(it => { const o = { name: String(it.name).trim(), qty: num(it.qty) ?? 1 }; for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre']) if (num(it[k]) != null) o[k] = num(it[k]); return o })
      const r = validateAction(clean, TOOLS)
      if (r.ok) out.push(r.action); else errs.push(r.error)
    }
    if (errs.length) { setErrors(errs); return }
    onSave(out)
  }
  return (
    <div class="stack" style={{ gap: '12px' }}>
      {acts.map((a, i) => {
        const tool = TOOLS.find(t => t.name === a.name)
        return (
          <fieldset key={i} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
            <legend class="tag" style={{ marginBottom: '6px' }}>{a.name.replace(/_/g, ' ')}</legend>
            {a.name === 'log_food' && (a.args.items || []).map((it, n) => (
              <div key={n} style={{ display: 'grid', gridTemplateColumns: '2fr 0.8fr 1fr 1fr', gap: '6px' }}>
                <input class="input" aria-label="Food" value={it.name} onInput={e => setItem(i, n, 'name', e.currentTarget.value)} />
                <input class="input" aria-label="Servings" inputMode="decimal" value={it.qty ?? 1} onInput={e => setItem(i, n, 'qty', e.currentTarget.value)} />
                <input class="input" aria-label="kcal" placeholder="kcal" inputMode="decimal" value={it.kcal ?? ''} onInput={e => setItem(i, n, 'kcal', e.currentTarget.value)} />
                <input class="input" aria-label="Protein g" placeholder="prot g" inputMode="decimal" value={it.protein ?? ''} onInput={e => setItem(i, n, 'protein', e.currentTarget.value)} />
              </div>
            ))}
            {a.name === 'log_food' && <div class="foot">Leave kcal/protein empty to use remembered or database values.</div>}
            {Object.entries(tool.params).filter(([k, p]) => k !== 'items' && !(p.type === 'array' && k === 'aliases')).map(([k, p]) => {
              const v = a.args[k]
              const lab = <span>{k}{p.required ? '' : ' (optional)'}</span>
              if (p.enum) return (
                <label class="field" key={k}>{lab}
                  <select class="input" value={v ?? ''} onChange={e => setArg(i, k, e.currentTarget.value === '' ? undefined : (p.type === 'integer' ? Number(e.currentTarget.value) : e.currentTarget.value))}>
                    {!p.required && <option value="">—</option>}
                    {(k === 'slot' ? SLOT_ENUM : p.enum).map(o => <option key={o} value={o}>{String(o).replace('_', ' ')}</option>)}
                  </select>
                </label>
              )
              if (p.type === 'boolean') return <label class="row" key={k}><input type="checkbox" checked={!!v} onChange={e => setArg(i, k, e.currentTarget.checked)} />{k}</label>
              if (p.type === 'array') return <label class="field" key={k}>{lab}<input class="input" value={(v || []).join(', ')} onInput={e => setArg(i, k, e.currentTarget.value.split(',').map(s => s.trim()).filter(Boolean))} /></label>
              const type = p.type === 'date' ? 'date' : p.type === 'time' ? 'time' : 'text'
              return (
                <label class="field" key={k}>{lab}
                  <input class="input" type={type} inputMode={p.type === 'number' || p.type === 'integer' ? 'decimal' : undefined} value={v ?? ''}
                    onInput={e => setArg(i, k, e.currentTarget.value === '' ? undefined : e.currentTarget.value)} />
                </label>
              )
            })}
          </fieldset>
        )
      })}
      {errors.map(e => <div key={e} class="small" style={{ color: 'var(--bad)' }}>{e}</div>)}
      <div class="row"><button class="btn primary" onClick={save}>Save</button><button class="btn ghost" onClick={onCancel}>Back</button></div>
    </div>
  )
}

export { shortDate }
