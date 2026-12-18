import { useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { cv } from '../ui/charts.jsx'
import { ProfileFields, GoalFields, RoutineFields } from './settings.jsx'
import { TEMPLATES, DEFAULT_TEMPLATES, trackerFromTemplate, clone } from '../lib/model.js'
import { targetsFor } from '../lib/targets.js'
import { importJson } from '../lib/importer.js'
import { pickTextFile } from '../lib/platform.js'

const PICKS = ['water', 'weight', 'sleep', 'workout', 'supplements', 'cigarettes', 'caffeine']
const DESC = {
  water: 'Glasses or ml, with a daily goal', weight: 'Morning weight, with a 7-day average', sleep: 'Bed and wake times',
  workout: 'Done, partial or skipped', supplements: 'A daily checklist', cigarettes: 'Count, with regular and small', caffeine: 'Tea and coffee in mg, with a limit'
}
const ICON = { water: 'drop', weight: 'scale', sleep: 'moon', workout: 'dumbbell', supplements: 'pill', cigarettes: 'smoke', caffeine: 'cup' }
const SUPPS = ['Multivitamin', 'Vitamin D', 'B12', 'Omega-3', 'Probiotic', 'Creatine', 'Iron', 'Magnesium', 'Vitamin C', 'Calcium']

export function AppMark({ size = 84 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" class="hero-mark" role="img" aria-label="Fuel">
      <defs><linearGradient id="mk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3C8A49" /><stop offset="1" stop-color="#1F5129" /></linearGradient></defs>
      <rect width="100" height="100" rx="24" fill="url(#mk)" />
      <circle cx="50" cy="52" r="30" fill="#F8FAF6" opacity=".14" />
      <circle cx="50" cy="52" r="20" fill="none" stroke="#F8FAF6" stroke-width="7" stroke-dasharray="94 126" stroke-linecap="round" transform="rotate(-90 50 52)" />
      <circle cx="22" cy="24" r="8" fill="#E2A92C" /><circle cx="78" cy="24" r="8" fill="#6E9FD6" />
      <circle cx="22" cy="80" r="8" fill="#D08E52" /><circle cx="78" cy="80" r="8" fill="#E0604F" />
    </svg>
  )
}

export function Onboarding() {
  const app = useApp()
  const [step, setStep] = useState(0)
  const [p, setP] = useState(app.doc.profile)
  const [picks, setPicks] = useState(new Set(DEFAULT_TEMPLATES.filter(k => k !== 'food')))
  const [supps, setSupps] = useState(new Set(['B12', 'Vitamin D']))
  const set = (k, v) => setP(x => ({ ...x, [k]: v }))
  const tog = (s, setS, v) => { const n = new Set(s); n.has(v) ? n.delete(v) : n.add(v); setS(n) }
  const steps = 5
  const finish = () => {
    const d = clone(app.doc)
    d.profile = { ...p, onboarded: true }
    for (const k of PICKS) {
      if (!picks.has(k) || d.trackers.some(t => t.id === k)) continue
      const t = trackerFromTemplate(k, app.today)
      if (k === 'supplements') t.items = SUPPS.filter(s => supps.has(s))
      d.trackers.push(t)
    }
    app.setDoc(d)
  }
  const restore = async () => {
    const text = await pickTextFile()
    if (!text) return
    try {
      const { doc } = importJson(app.doc, JSON.parse(text), app.today)
      doc.profile = { ...doc.profile, onboarded: true }
      app.setDoc(doc)
    } catch (e) { app.showToast(e.message || 'Could not read that file', false) }
  }
  const tg = targetsFor(p, {}, { training: true })
  const next = () => setStep(s => s + 1)
  const back = <button class="btn ghost" onClick={() => setStep(s => s - 1)}>Back</button>
  return (
    <div class="onb" role="main">
      {step > 0 && <div class="progress" aria-hidden="true">{Array.from({ length: steps }).map((_, i) => <i key={i} class={i < step ? 'on' : ''} />)}</div>}
      {step === 0 && (
        <>
          <div style={{ marginTop: '8vh' }}><AppMark /></div>
          <h1>Fuel</h1>
          <p class="lead">Track food, water, sleep, workouts and anything else — by chatting, tapping or scanning a label. Everything stays on your iPhone.</p>
          <div class="stack" style={{ gap: '12px' }}>
            {[['spark', 'Just say it', '“tea”, “2 rotis and dal”, “+1 small cigarette”'], ['camera', 'Scan packed food', 'Nutrition labels are read on the phone'], ['trends', 'See how it is going', 'Colourful charts, streaks and a month calendar']].map(([ic, a, b]) => (
              <div class="row" key={a} style={{ alignItems: 'flex-start' }}>
                <span class="icon-btn" style={{ background: 'var(--acc-soft)', color: 'var(--acc)' }}><Icon name={ic} /></span>
                <div><b>{a}</b><div class="small muted">{b}</div></div>
              </div>
            ))}
          </div>
          <div class="foot-btns">
            <button class="btn primary block" onClick={next}>Get started</button>
            <button class="btn ghost block" onClick={restore}>Restore a backup</button>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <h1>About you</h1>
          <p class="lead">Optional. Used only to work out your daily calories and protein.</p>
          <ProfileFields p={p} set={set} />
          <div class="foot-btns"><button class="btn primary block" onClick={next}>Continue</button><div class="row">{back}<span class="spacer" /><button class="btn ghost" onClick={next}>Skip</button></div></div>
        </>
      )}
      {step === 2 && (
        <>
          <h1>Your goal</h1>
          <p class="lead">Targets shift a little on training days (and a bit more carbs on leg days).</p>
          <GoalFields p={p} set={set} />
          <div class="foot-btns"><button class="btn primary block" onClick={next}>Continue</button>{back}</div>
        </>
      )}
      {step === 3 && (
        <>
          <h1>Your routine</h1>
          <p class="lead">Up late? Set when your day starts so night-time snacks land on the right day.</p>
          <RoutineFields p={p} set={set} />
          <div class="foot-btns"><button class="btn primary block" onClick={next}>Continue</button>{back}</div>
        </>
      )}
      {step === 4 && (
        <>
          <h1>What to track</h1>
          <p class="lead">Food is always on. Add or stop any tracker later, or just say “start tracking steps”.</p>
          <div class="stack" style={{ gap: '8px' }}>
            {PICKS.map(k => (
              <button key={k} class={'pick' + (picks.has(k) ? ' on' : '')} aria-pressed={picks.has(k)} onClick={() => tog(picks, setPicks, k)}>
                <span class="ic" style={{ background: cv(TEMPLATES[k].color) }}><Icon name={ICON[k]} size={20} /></span>
                <span class="txt"><b>{TEMPLATES[k].name}</b><span>{DESC[k]}</span></span>
                <span class="check">{picks.has(k) && <Icon name="check" size={16} />}</span>
              </button>
            ))}
          </div>
          {picks.has('supplements') && (
            <div class="field" style={{ marginTop: '14px' }}><span>Supplements you take</span>
              <div class="chips">{SUPPS.map(s => <button key={s} class={'chip' + (supps.has(s) ? ' on' : '')} aria-pressed={supps.has(s)} onClick={() => tog(supps, setSupps, s)}>{s}</button>)}</div>
            </div>
          )}
          <div class="foot-btns"><button class="btn primary block" onClick={next}>Continue</button>{back}</div>
        </>
      )}
      {step === 5 && (
        <>
          <h1>You're set</h1>
          <p class="lead">Your targets on a training day:</p>
          <div class="stats">
            <div class="stat"><div class="v num">{tg.kcal}<small>kcal</small></div><div class="l">Calories</div></div>
            <div class="stat"><div class="v num">{tg.protein}<small>g</small></div><div class="l">Protein</div></div>
            <div class="stat"><div class="v num">{tg.carbs}<small>g</small></div><div class="l">Carbs</div></div>
            <div class="stat"><div class="v num">{tg.fat}<small>g</small></div><div class="l">Fat</div></div>
          </div>
          <p class="small muted">Change them any time in Settings. Fuel learns your usual foods as you log them.</p>
          <div class="foot-btns"><button class="btn primary block" onClick={finish}>Start using Fuel</button>{back}</div>
        </>
      )}
    </div>
  )
}
