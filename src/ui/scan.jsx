// Scan a packaged-food label: photo -> on-device text recognition (OssAI.ocr, Apple Vision) ->
// rule-based parser -> confirm card with a servings stepper -> log + remember. No AI model needed.
import { useMemo, useState } from 'preact/hooks'
import { useApp } from './ctx.js'
import { Sheet } from './sheet.jsx'
import { Icon } from './icons.jsx'
import { parseLabel, labelToItem } from '../lib/label.js'
import { takePhoto } from '../lib/platform.js'
import { OssAI } from '@oss/ai'
import { SLOT_ENUM } from '../lib/tools-def.js'
import { guessSlot } from '../lib/foods.js'
import { shortDate } from '../lib/dates.js'

export function ScanSheet({ onClose, initialText }) {
  const app = useApp()
  const [stage, setStage] = useState(initialText ? 'result' : 'start')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [raw, setRaw] = useState(initialText || '')
  const [paste, setPaste] = useState(false)
  const parsed = useMemo(() => (raw ? parseLabel(raw) : null), [raw])
  const [name, setName] = useState('')
  const [basis, setBasis] = useState(null)
  const [servings, setServings] = useState(1)
  const [grams, setGrams] = useState(100)
  const [slot, setSlot] = useState(() => guessSlot(new Date().getHours()))
  const [edits, setEdits] = useState({})
  const date = app.tab === 'today' ? app.date : app.today

  const b = basis || parsed?.basis
  const item = parsed && b ? labelToItem(parsed, { name: name.trim() || 'Scanned food', basis: b, amount: b === 'serving' ? servings : grams }) : null
  const final = item ? { ...item, ...Object.fromEntries(Object.entries(edits).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, Number(v)])) } : null

  async function scan() {
    setBusy(true); setMsg('')
    try {
      const b64 = await takePhoto()
      if (!b64) { setBusy(false); return }
      const r = await OssAI.ocr({ base64: b64 })
      setRaw(r.text || '')
      setStage('result')
    } catch (e) {
      setMsg('Text recognition is not available in this build. Type or paste the label numbers below instead.')
      setPaste(true)
    }
    setBusy(false)
  }

  function log() {
    if (!final) return
    const perServing = b === 'serving' ? servings : 1
    const one = k => (final[k] == null ? undefined : Math.round((final[k] / perServing) * 10) / 10)
    const actions = [
      { name: 'log_food', args: { items: [{ name: final.name, qty: b === 'serving' ? servings : 1, kcal: final.kcal, protein: final.protein ?? 0, carbs: final.carbs ?? 0, fat: final.fat ?? 0, fibre: final.fibre ?? 0 }], slot, date } },
      { name: 'remember_food', args: { name: final.name, serving: b === 'serving' ? (parsed.serving ? `${parsed.serving.grams} ${parsed.serving.unit}` : '1 serving') : `${grams} ${parsed.serving?.unit || 'g'}`, kcal: one('kcal') ?? 0, protein: one('protein'), carbs: one('carbs'), fat: one('fat'), fibre: one('fibre') } }
    ]
    const { results } = app.commit(actions, { trustGiven: true, via: 'label' })
    if (results.every(r => r.ok)) onClose()
  }

  const cell = (k, label, unit) => (
    <label class="field" key={k}>
      <span>{label}</span>
      <input class="input num" inputMode="decimal" value={edits[k] ?? (final?.[k] ?? '')} onInput={e => setEdits({ ...edits, [k]: e.currentTarget.value })} aria-label={`${label} ${unit}`} />
    </label>
  )

  return (
    <Sheet title="Scan a label" onClose={onClose} tall>
      {stage === 'start' && (
        <div class="stack">
          <div class="card" style={{ textAlign: 'center' }}>
            <div style={{ color: 'var(--acc)', display: 'grid', placeItems: 'center', margin: '8px 0' }}><Icon name="camera" size={44} stroke={1.6} /></div>
            <h2>Photo of the nutrition table</h2>
            <p class="small muted" style={{ margin: '0 0 14px' }}>Text is read on your iPhone. Works for Indian and international labels, per 100 g and per serving. Nothing is uploaded.</p>
            <button class="btn primary block" onClick={scan} disabled={busy}>{busy ? 'Reading…' : 'Take or choose a photo'}</button>
          </div>
          {msg && <div class="small" style={{ color: 'var(--warn)' }}>{msg}</div>}
          {!paste && <button class="btn ghost" onClick={() => setPaste(true)}>Type or paste label text instead</button>}
          {paste && (
            <div class="stack" style={{ gap: '8px' }}>
              <textarea class="input" rows={7} placeholder={'Energy 394 kcal 130 kcal\nProtein 78.8 g 26 g\n…'} value={raw} onInput={e => setRaw(e.currentTarget.value)} aria-label="Label text" />
              <button class="btn primary" disabled={!raw.trim()} onClick={() => setStage('result')}>Read these numbers</button>
            </div>
          )}
        </div>
      )}
      {stage === 'result' && parsed && (
        <div class="stack">
          {!parsed.basis ? (
            <div class="card">
              <b>No nutrition values found.</b>
              <p class="small muted">{parsed.warnings[0]}</p>
              <button class="btn" onClick={() => { setStage('start'); setRaw('') }}>Try again</button>
            </div>
          ) : (
            <>
              <label class="field"><span>Name</span><input class="input" value={name} placeholder="e.g. Protein bar" onInput={e => setName(e.currentTarget.value)} /></label>
              <div class="seg" role="radiogroup" aria-label="Portion">
                {parsed.perServing && <button role="radio" aria-checked={b === 'serving'} class={b === 'serving' ? 'on' : ''} onClick={() => setBasis('serving')}>
                  Servings{parsed.serving ? ` (${parsed.serving.grams} ${parsed.serving.unit})` : ''}</button>}
                {parsed.per100 && <button role="radio" aria-checked={b === '100g'} class={b === '100g' ? 'on' : ''} onClick={() => setBasis('100g')}>By weight</button>}
              </div>
              <div class="row" style={{ justifyContent: 'center' }}>
                {b === 'serving' ? (
                  <div class="stepper" role="group" aria-label="Servings">
                    <button onClick={() => { setServings(s => Math.max(0.5, s - 0.5)); setEdits({}) }} aria-label="Fewer servings">−</button>
                    <span class="val num" style={{ fontSize: '1.3rem' }}>{servings}</span>
                    <button onClick={() => { setServings(s => s + 0.5); setEdits({}) }} aria-label="More servings">+</button>
                  </div>
                ) : (
                  <label class="row"><input class="input num" style={{ width: '110px', textAlign: 'center' }} inputMode="decimal" value={grams} onInput={e => { setGrams(Number(e.currentTarget.value) || 0); setEdits({}) }} aria-label="Amount in grams" /> {parsed.serving?.unit || 'g'}</label>
                )}
              </div>
              <div class="card">
                <div class="grid3">{cell('kcal', 'kcal', '')}{cell('protein', 'Protein', 'g')}{cell('carbs', 'Carbs', 'g')}</div>
                <div class="grid3" style={{ marginTop: '8px' }}>{cell('fat', 'Fat', 'g')}{cell('fibre', 'Fibre', 'g')}
                  <label class="field"><span>Meal</span><select class="input" value={slot} onChange={e => setSlot(e.currentTarget.value)}>{SLOT_ENUM.map(s => <option key={s}>{s}</option>)}</select></label>
                </div>
                {parsed.servingsPerPack && <div class="foot" style={{ marginTop: '8px' }}>{parsed.servingsPerPack} servings per pack</div>}
              </div>
              {parsed.warnings.map(w => <div key={w} class="small" style={{ color: 'var(--warn)' }}>{w}</div>)}
              <button class="btn primary block" onClick={log}>Log{date !== app.today ? ` for ${shortDate(date)}` : ''} & remember</button>
              <div class="foot">Fuel remembers this food, so next time just type its name.</div>
            </>
          )}
        </div>
      )}
    </Sheet>
  )
}
