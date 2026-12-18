import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { AppCtx } from './ui/ctx.js'
import { Icon } from './ui/icons.jsx'
import { ChatSheet } from './ui/chat.jsx'
import { ScanSheet } from './ui/scan.jsx'
import { StoreUpdateBanner } from './ui/store-banner.jsx'
import { Today } from './screens/today.jsx'
import { Trends } from './screens/trends.jsx'
import { Trackers } from './screens/trackers.jsx'
import { Library } from './screens/library.jsx'
import { Settings } from './screens/settings.jsx'
import { Onboarding } from './screens/onboarding.jsx'
import { applyActions } from './lib/actions.js'
import { clone } from './lib/model.js'
import { dayOf, shortDate, friendlyDay } from './lib/dates.js'
import { aiStatus } from './lib/chat.js'
import { OssAI } from '@oss/ai'
import { TOOLS } from './lib/tools-def.js'

const TABS = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'trends', label: 'Trends', icon: 'trends' },
  { id: 'trackers', label: 'Trackers', icon: 'trackers' },
  { id: 'library', label: 'Foods', icon: 'library' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
]

const DATED = new Set(TOOLS.filter(t => t.params.date).map(t => t.name))

function useTheme(pref) {
  useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
    const apply = () => {
      const dark = pref === 'dark' || (pref !== 'light' && mq && mq.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      const meta = document.querySelector('meta[name="theme-color"]')
      if (meta) meta.setAttribute('content', dark ? '#0F1511' : '#EDF0EA')
    }
    apply()
    if (mq && mq.addEventListener) { mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply) }
  }, [pref])
}

export function App({ initialDoc, store, readOnly, initial = {} }) {
  const [doc, setDocState] = useState(initialDoc)
  const [now, setNow] = useState(() => initial.now || new Date())
  const today = dayOf(now, doc.profile.dayStartHour ?? 4)
  const [tab, setTab] = useState(initial.tab || 'today')
  const [date, setDate] = useState(today)
  const [sheet, setSheet] = useState(null)
  const [chatOpen, setChatOpen] = useState(!!initial.chat)
  const [scanOpen, setScanOpen] = useState(false)
  const [messages, setMessages] = useState(initial.messages || [])
  const [undo, setUndo] = useState(null)
  const [toast, setToast] = useState(null)
  const [ai, setAi] = useState({ available: false, engine: 'none', checking: true })
  const [focus, setFocus] = useState(null) // e.g. the tracker open on the Trackers tab, for chat context
  const toastTimer = useRef(null)
  useTheme(doc.settings?.theme || 'system')

  // keep "today" right across midnight / the day-start hour and when the app comes back
  useEffect(() => {
    if (initial.now) return
    const tick = () => setNow(new Date())
    const id = setInterval(tick, 60000)
    const vis = () => { if (document.visibilityState === 'visible') { tick(); refreshAi() } }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [])
  const lastToday = useRef(today)
  useEffect(() => { if (lastToday.current !== today) { if (date === lastToday.current) setDate(today); lastToday.current = today } }, [today])

  const refreshAi = useCallback(async () => {
    const s = await aiStatus(OssAI)
    setAi({ ...s, checking: false })
  }, [])
  useEffect(() => { refreshAi() }, [])

  const setDoc = useCallback(next => {
    setDocState(next)
    if (!readOnly) store.save(next)
  }, [store, readOnly])

  const showToast = useCallback((text, withUndo) => {
    setToast({ text, withUndo })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 4500)
  }, [])

  const ctxFor = useCallback(extra => ({ today, now: new Date(), startHour: doc.profile.dayStartHour ?? 4, ...extra }), [today, doc])

  /** Apply validated actions; keeps an Undo. Returns the results. */
  const commit = useCallback((actions, opts = {}) => {
    const { doc: next, results, changed } = applyActions(doc, actions, ctxFor({ userText: opts.userText, via: opts.via, trustGiven: opts.trustGiven }))
    if (changed) {
      const token = Date.now() + Math.random()
      setDoc(next)
      setUndo({ doc, token, label: results.filter(r => r.ok).map(r => r.summary).join(' · ') })
      if (opts.toast !== false) {
        const r = results.find(x => x.ok)
        if (r) showToast(r.summary, true)
      }
      return { results, token }
    }
    const err = results.find(r => !r.ok)
    if (err && opts.toast !== false) showToast(err.error, false)
    return { results, token: null }
  }, [doc, ctxFor, setDoc, showToast])

  /** Direct edits from forms: fn mutates a copy. */
  const mutate = useCallback((fn, label = 'Saved') => {
    const next = clone(doc)
    fn(next)
    next.updatedAt = new Date().toISOString()
    setDoc(next)
    setUndo({ doc, token: Date.now(), label })
    showToast(label, true)
  }, [doc, setDoc, showToast])

  const doUndo = useCallback(() => {
    if (!undo) return
    setDoc(undo.doc)
    setUndo(null)
    showToast('Undone', false)
  }, [undo, setDoc, showToast])

  const context = useMemo(() => {
    if (tab === 'today') return `Today tab, showing ${date === today ? 'today' : friendlyDay(date, today) + ' (' + date + ')'}`
    if (tab === 'trends') return 'Trends tab'
    if (tab === 'trackers') return focus ? `Tracker ${focus}` : 'Trackers tab'
    if (tab === 'library') return 'Foods library'
    return 'Settings'
  }, [tab, date, today, focus])

  /** Actions from chat default to the day on screen when it is not today. */
  const defaultDate = tab === 'today' && date !== today ? date : null
  const withScreenDate = useCallback(actions => actions.map(a => (defaultDate && DATED.has(a.name) && !a.args.date ? { ...a, args: { ...a.args, date: defaultDate } } : a)), [defaultDate])

  const value = {
    doc, today, now, date, setDate, tab, setTab, commit, mutate, undo, doUndo, setDoc, showToast, ctxFor,
    openSheet: setSheet, closeSheet: () => setSheet(null), openChat: () => setChatOpen(true), openScan: () => setScanOpen(true),
    messages, setMessages, ai, refreshAi, context, withScreenDate, store, readOnly, focus, setFocus
  }

  if (!doc.profile.onboarded) {
    return <AppCtx.Provider value={value}><Onboarding /></AppCtx.Provider>
  }

  const Screen = { today: Today, trends: Trends, trackers: Trackers, library: Library, settings: Settings }[tab]
  return (
    <AppCtx.Provider value={value}>
      <main><Screen key={tab} /></main>
      <nav class="dock" aria-label="Main">
        <div class="chatbar">
          <button class="ask" onClick={() => setChatOpen(true)} aria-label="Chat: ask or log anything">
            <span class="spark"><Icon name="spark" /></span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{tab === 'today' && date !== today ? `Log for ${shortDate(date)}…` : 'Log or ask… “2 rotis and dal”'}</span>
          </button>
          <button class="icon-btn" onClick={() => setScanOpen(true)} aria-label="Scan a nutrition label"><Icon name="camera" /></button>
        </div>
        <div class="tabbar" role="tablist">
          {TABS.map(t => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} class={tab === t.id ? 'on' : ''}
              onClick={() => { setTab(t.id); setFocus(null); if (t.id === 'today' && tab === 'today') setDate(today) }}>
              <Icon name={t.icon} size={24} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </nav>
      {sheet}
      {chatOpen && <ChatSheet onClose={() => setChatOpen(false)} />}
      {scanOpen && <ScanSheet onClose={() => setScanOpen(false)} />}
      {toast && !chatOpen && !sheet && !scanOpen && (
        <div class="toast" role="status">
          <span>{toast.text}</span>
          {toast.withUndo && undo && <button onClick={() => { doUndo(); setToast(null) }}>Undo</button>}
        </div>
      )}
      {readOnly && <div class="banner" role="alert"><b>Read-only.</b> This data was saved by a newer version of Fuel. Update Fuel to make changes.</div>}
      <StoreUpdateBanner hidden={!!sheet || chatOpen} />
    </AppCtx.Provider>
  )
}
