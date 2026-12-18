import { useMemo, useState } from 'preact/hooks'
import { useApp } from '../ui/ctx.js'
import { Icon } from '../ui/icons.jsx'
import { Sheet } from '../ui/sheet.jsx'
import { rankFoods, searchFoods, FOOD_DB, coreName, MACROS } from '../lib/foods.js'
import { fmtNum } from '../lib/model.js'
import { shortDate } from '../lib/dates.js'

export function Library() {
  const app = useApp()
  const { doc, today } = app
  const [q, setQ] = useState('')
  const [tab, setTab] = useState('mine')
  const mine = useMemo(() => rankFoods(doc, new Date(), today), [doc, today])
  const list = q.trim()
    ? searchFoods(doc, q, 40).filter(f => tab === 'mine' ? f.from === 'memory' : true)
    : tab === 'mine' ? mine.map(f => ({ ...f, from: 'memory' })) : FOOD_DB.map(f => ({ ...f, from: 'database' }))
  return (
    <div class="screen">
      <header class="screen-head">
        <div><h1>Foods</h1><div class="sub">{Object.keys(doc.foods).length} remembered · {FOOD_DB.length} in the database</div></div>
        <button class="icon-btn" style={{ background: 'var(--acc)', color: 'var(--on-acc)' }} onClick={() => app.openSheet(<FoodSheet food={null} />)} aria-label="Add a food"><Icon name="plus" /></button>
      </header>
      <div class="stack">
        <label class="row" style={{ background: 'var(--raised)', borderRadius: '14px', border: '1px solid var(--hair)', padding: '0 12px' }}>
          <Icon name="search" size={20} />
          <input class="input" style={{ border: 0, background: 'transparent', boxShadow: 'none' }} value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Search foods" aria-label="Search foods" />
        </label>
        <div class="seg" role="radiogroup" aria-label="Which foods">
          <button role="radio" aria-checked={tab === 'mine'} class={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}>My foods</button>
          <button role="radio" aria-checked={tab === 'all'} class={tab === 'all' ? 'on' : ''} onClick={() => setTab('all')}>Database</button>
        </div>
        {tab === 'mine' && !mine.length && !q && (
          <div class="card empty-state">
            <Icon name="star" size={30} />
            <p>Everything you log is remembered here with its nutrition, ranked by how often and when you eat it. Then “tea” or one tap logs it again.</p>
          </div>
        )}
        {list.length > 0 && (
          <section class="card" style={{ padding: '4px 16px' }}>
            <div class="list">
              {list.map(f => (
                <button class="list-row" key={(f.from || '') + f.key} onClick={() => app.openSheet(<FoodSheet food={f} />)}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{f.name}</b>{f.estimate && <span class="badge warn" style={{ marginLeft: '6px' }}>estimate</span>}
                    <div class="foot">{f.serving || 'serving'}{f.count ? ` · logged ${f.count}×` : ''}{f.lastUsed ? ` · last ${shortDate(f.lastUsed)}` : ''}</div>
                  </span>
                  <span style={{ textAlign: 'right' }} class="small">
                    <b class="num">{f.kcal == null ? '?' : Math.round(f.kcal)}</b> kcal
                    <div class="foot">{fmtNum(f.protein || 0)} g protein</div>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        <div class="foot" style={{ textAlign: 'center' }}>Database values are typical portions; scan a pack for exact numbers.</div>
      </div>
    </div>
  )
}

function FoodSheet({ food }) {
  const app = useApp()
  const isMine = food && food.from === 'memory'
  const [form, setForm] = useState(() => ({
    name: food?.name || '', serving: food?.serving || '', aliases: (food?.aliases || []).join(', '),
    ...Object.fromEntries(MACROS.map(m => [m, food?.[m] ?? '']))
  }))
  const [qty, setQty] = useState(1)
  const set = (k, v) => setForm({ ...form, [k]: v })
  const n = v => (v === '' || v == null ? undefined : Number(v))
  const saveArgs = () => ({ name: form.name.trim(), serving: form.serving.trim() || undefined, aliases: form.aliases.split(',').map(s => s.trim()).filter(Boolean), kcal: n(form.kcal) ?? 0, protein: n(form.protein), carbs: n(form.carbs), fat: n(form.fat), fibre: n(form.fibre) })
  const save = () => {
    if (!form.name.trim()) return
    const key = isMine ? food.key : null
    app.mutate(d => {
      if (key && coreName(form.name) !== key) delete d.foods[key]
      const prev = key ? food : {}
      const nk = coreName(form.name)
      d.foods[nk] = { ...(d.foods[nk] || {}), count: prev.count || 0, hours: prev.hours || Array(24).fill(0), slots: prev.slots || {}, lastUsed: prev.lastUsed, ...saveArgs(), key: nk, pinned: true, estimate: false }
    }, `Saved ${form.name.trim()}`)
    app.closeSheet()
  }
  const log = () => {
    const a = saveArgs()
    const { results } = app.commit([{ name: 'log_food', args: { items: [{ name: a.name, qty }], date: app.tab === 'today' ? app.date : app.today } }], { via: 'library' })
    if (results[0]?.ok) app.closeSheet()
  }
  const forget = () => { app.mutate(d => { delete d.foods[food.key] }, `Forgot ${food.name}`); app.closeSheet() }
  const inp = (k, label) => <label class="field" key={k}><span>{label}</span><input class="input num" inputMode="decimal" value={form[k]} onInput={e => set(k, e.currentTarget.value)} /></label>
  return (
    <Sheet title={food ? food.name : 'New food'} onClose={app.closeSheet}>
      <div class="stack">
        {food && (
          <div class="card row">
            <div class="stepper" role="group" aria-label="Servings">
              <button onClick={() => setQty(x => Math.max(0.5, x - 0.5))} aria-label="Fewer">−</button>
              <span class="val num">{qty}</span>
              <button onClick={() => setQty(x => x + 0.5)} aria-label="More">+</button>
            </div>
            <span class="spacer" />
            <button class="btn primary" onClick={log}>Log {qty !== 1 ? `${qty} × ` : ''}now</button>
          </div>
        )}
        <label class="field"><span>Name</span><input class="input" value={form.name} onInput={e => set('name', e.currentTarget.value)} placeholder="e.g. Post-workout shake" /></label>
        <label class="field"><span>One serving is</span><input class="input" value={form.serving} onInput={e => set('serving', e.currentTarget.value)} placeholder="e.g. 1 scoop + 300 ml milk" /></label>
        <div class="grid3">{inp('kcal', 'kcal')}{inp('protein', 'Protein g')}{inp('carbs', 'Carbs g')}</div>
        <div class="grid2">{inp('fat', 'Fat g')}{inp('fibre', 'Fibre g')}</div>
        <label class="field"><span>Other names (comma separated)</span><input class="input" value={form.aliases} onInput={e => set('aliases', e.currentTarget.value)} placeholder="e.g. my shake, usual shake" /></label>
        <div class="row">
          <button class="btn primary" onClick={save} disabled={!form.name.trim()}>{isMine ? 'Save' : 'Save to my foods'}</button>
          <span class="spacer" />
          {isMine && <button class="btn danger" onClick={forget}><Icon name="trash" size={18} />Forget</button>}
        </div>
      </div>
    </Sheet>
  )
}
