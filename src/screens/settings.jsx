import { useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { Sheet } from '../ui/sheet.jsx'
import { engineName } from '../ui/chat.jsx'
import { ACTIVITY, GOALS, targetsFor, targetsForDay } from '../lib/targets.js'
import { exportJson, exportCsv, importJson } from '../lib/importer.js'
import { shareFile, pickTextFile } from '../lib/platform.js'
import { OssAI } from '@oss/ai'

const DIETS = { veg: 'Vegetarian', eggetarian: 'Eggetarian', vegan: 'Vegan', nonveg: 'Non-vegetarian' }
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'

export function ProfileFields({ p, set }) {
  const num = (k, label, ph) => (
    <label class="field"><span>{label}</span><input class="input num" inputMode="decimal" value={p[k] ?? ''} placeholder={ph}
      onInput={e => set(k, e.currentTarget.value === '' ? null : Number(e.currentTarget.value))} /></label>
  )
  return (
    <div class="stack" style={{ gap: '10px' }}>
      <div class="grid3">{num('age', 'Age', 'years')}{num('heightCm', 'Height', 'cm')}{num('weightKg', 'Weight', 'kg')}</div>
      <div class="field"><span>Sex (for the calorie formula)</span>
        <div class="seg">{[['male', 'Male'], ['female', 'Female'], [null, 'Skip']].map(([k, l]) => <button key={l} class={p.sex === k ? 'on' : ''} onClick={() => set('sex', k)}>{l}</button>)}</div>
      </div>
      <label class="field"><span>Daily activity (outside workouts)</span>
        <select class="input" value={p.activity} onChange={e => set('activity', e.currentTarget.value)}>{Object.entries(ACTIVITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      </label>
    </div>
  )
}

export function GoalFields({ p, set }) {
  return (
    <div class="stack" style={{ gap: '10px' }}>
      <div class="field"><span>Goal</span>
        <div class="chips">{Object.entries(GOALS).map(([k, v]) => <button key={k} class={'chip' + (p.goal === k ? ' on' : '')} onClick={() => set('goal', k)}>{v.label}</button>)}</div>
      </div>
      <div class="field"><span>Diet</span>
        <div class="chips">{Object.entries(DIETS).map(([k, v]) => <button key={k} class={'chip' + (p.diet === k ? ' on' : '')} onClick={() => set('diet', k)}>{v}</button>)}</div>
      </div>
    </div>
  )
}

export function RoutineFields({ p, set }) {
  const toggle = d => set('workoutDays', (p.workoutDays || []).includes(d) ? p.workoutDays.filter(x => x !== d) : [...(p.workoutDays || []), d].sort())
  return (
    <div class="stack" style={{ gap: '10px' }}>
      <div class="field"><span>Workout days</span>
        <div class="chips">{[1, 2, 3, 4, 5, 6, 0].map(d => <button key={d} class={'chip' + ((p.workoutDays || []).includes(d) ? ' on' : '')} aria-pressed={(p.workoutDays || []).includes(d)} onClick={() => toggle(d)}>{WD[d]}</button>)}</div>
      </div>
      <label class="field"><span>My day starts at</span>
        <select class="input" value={p.dayStartHour ?? 4} onChange={e => set('dayStartHour', Number(e.currentTarget.value))}>
          {Array.from({ length: 13 }, (_, h) => <option key={h} value={h}>{h === 0 ? 'Midnight' : h === 12 ? 'Noon' : `${h} am`}</option>)}
        </select>
      </label>
      <div class="foot">Anything you log before this hour counts for the day before — handy when you are up past midnight.</div>
    </div>
  )
}

export function Settings() {
  const app = useApp()
  const { doc, today } = app
  const [p, setP] = useState(doc.profile)
  const dirty = JSON.stringify(p) !== JSON.stringify(doc.profile)
  const set = (k, v) => setP(x => ({ ...x, [k]: v }))
  const tg = targetsForDay({ ...doc, profile: p }, today)
  const auto = targetsFor(p, {}, { training: tg.training, legDay: tg.legDay })
  const [goals, setGoals] = useState(doc.goals || {})
  const goalsDirty = JSON.stringify(goals) !== JSON.stringify(doc.goals || {})
  const ai = app.ai

  const doImport = async () => {
    const text = await pickTextFile()
    if (!text) return
    let raw
    try { raw = JSON.parse(text) } catch { app.showToast('That file is not JSON.', false); return }
    try {
      const { doc: next, report } = importJson(doc, raw, today)
      app.openSheet(
        <Sheet title="Import" onClose={app.closeSheet}>
          <div class="stack">
            <p>{report.kind === 'fuel'
              ? `This Fuel backup has ${report.days} days and ${report.foods} foods. Restoring it replaces what is on this phone now (you can undo right after).`
              : `Found ${report.days} days with ${report.foods} foods and ${report.entries} other entries from the older tracker. They are added to what you have; importing the same file again adds nothing twice.`}</p>
            <button class="btn primary block" onClick={() => {
              app.setDoc(next); app.closeSheet(); app.showToast(report.kind === 'fuel' ? 'Backup restored' : `Imported ${report.days} days`, false)
            }}>{report.kind === 'fuel' ? 'Restore backup' : 'Import'}</button>
          </div>
        </Sheet>
      )
    } catch (e) { app.showToast(e.message, false) }
  }
  const stamp = today

  return (
    <div class="screen">
      <header class="screen-head"><div><h1>Settings</h1><div class="sub">Everything stays on this iPhone.</div></div></header>
      <div class="stack">
        <section class="card stack" style={{ gap: '12px' }}>
          <h2 style={{ margin: 0 }}>Profile</h2>
          <ProfileFields p={p} set={set} />
          <GoalFields p={p} set={set} />
          <RoutineFields p={p} set={set} />
          {dirty && <button class="btn primary" onClick={() => app.mutate(d => { d.profile = { ...p } }, 'Profile saved')}>Save profile</button>}
        </section>

        <section class="card stack" style={{ gap: '10px' }}>
          <div class="card-head" style={{ margin: 0 }}><h2>Daily targets</h2><span class="foot">{tg.training ? 'Training day' : 'Rest day'} today</span></div>
          <div class="foot">Worked out from your profile (Mifflin-St Jeor, goal, training or rest day). Type a number to fix one; clear it to go back to automatic.</div>
          <div class="grid3">
            {[['kcal', 'kcal'], ['protein', 'Protein g'], ['carbs', 'Carbs g'], ['fat', 'Fat g'], ['fibre', 'Fibre g']].map(([k, l]) => (
              <label class="field" key={k}><span>{l}</span>
                <input class="input num" inputMode="decimal" value={goals[k] ?? ''} placeholder={String(auto[k])}
                  onInput={e => setGoals(g => { const n = { ...g }; if (e.currentTarget.value === '') delete n[k]; else n[k] = Number(e.currentTarget.value); return n })} /></label>
            ))}
          </div>
          {goalsDirty && <button class="btn primary" onClick={() => app.mutate(d => { d.goals = { ...goals } }, 'Targets saved')}>Save targets</button>}
        </section>

        <section class="card stack" style={{ gap: '10px' }}>
          <h2 style={{ margin: 0 }}>AI</h2>
          <div class="row"><span class={'badge' + (ai.available ? ' good' : '')}>{ai.checking ? 'Checking…' : engineName(ai)}</span>{ai.shared === false && ai.available && <span class="badge">not shared</span>}</div>
          <p class="small muted" style={{ margin: 0 }}>
            {ai.available
              ? 'Chat runs on this iPhone. Your messages and data never leave it.'
              : 'Chat uses the free AI Engine app: Apple Intelligence when your iPhone has it, else one small model shared by every app from this store. Quick commands and label scanning work without it.'}
          </p>
          <div class="row wrap">
            {!ai.available && <button class="btn primary" onClick={() => OssAI.openEngine()}>Get AI Engine</button>}
            {ai.available && <button class="btn" onClick={() => OssAI.openEngine()}>Open AI Engine</button>}
            <button class="btn ghost" onClick={() => app.refreshAi()}>Check again</button>
          </div>
        </section>

        <section class="card stack" style={{ gap: '10px' }}>
          <h2 style={{ margin: 0 }}>Appearance</h2>
          <div class="seg" role="radiogroup" aria-label="Theme">
            {[['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(([k, l]) => (
              <button key={k} role="radio" aria-checked={(doc.settings?.theme || 'system') === k} class={(doc.settings?.theme || 'system') === k ? 'on' : ''}
                onClick={() => app.mutate(d => { d.settings = { ...(d.settings || {}), theme: k } }, `Theme: ${l}`)}>{l}</button>
            ))}
          </div>
        </section>

        <section class="card stack" style={{ gap: '10px' }}>
          <h2 style={{ margin: 0 }}>Your data</h2>
          <p class="small muted" style={{ margin: 0 }}>Saved only in Fuel's own storage on this iPhone, with a backup copy on every save. Export a copy now and then (Save to Files, AirDrop).</p>
          <div class="grid2">
            <button class="btn" onClick={() => shareFile(`fuel-backup-${stamp}.json`, exportJson(doc))}><Icon name="share" size={18} />Backup (JSON)</button>
            <button class="btn" onClick={() => shareFile(`fuel-${stamp}.csv`, exportCsv(doc), 'text/csv')}><Icon name="share" size={18} />Export CSV</button>
          </div>
          <button class="btn" onClick={doImport}><Icon name="download" size={18} />Import a backup or older tracker export</button>
        </section>

        <section class="card stack" style={{ gap: '8px' }}>
          <h2 style={{ margin: 0 }}>About</h2>
          <p class="small" style={{ margin: 0 }}>Fuel {VERSION} — a free, open-source daily tracker from the Open Source App Store. No account, no ads, no tracking. The only network request is a check for app updates.</p>
          <details class="small">
            <summary style={{ minHeight: '44px', display: 'flex', alignItems: 'center', fontWeight: 700 }}>Licences</summary>
            <ul style={{ margin: '4px 0 0', paddingLeft: '18px', display: 'grid', gap: '4px' }} class="muted">
              <li>Fuel — MIT License</li>
              <li>Bricolage Grotesque — SIL Open Font License 1.1 (The Bricolage Grotesque Project Authors)</li>
              <li>Atkinson Hyperlegible — SIL Open Font License 1.1 (Braille Institute of America)</li>
              <li>Preact — MIT License</li>
              <li>Capacitor and its plugins — MIT License</li>
              <li>Food values are generic estimates for typical portions, not medical advice.</li>
            </ul>
          </details>
          <div class="foot">Source: github.com/jatsrahul/open-source-ios-app-fuel</div>
        </section>
      </div>
    </div>
  )
}
