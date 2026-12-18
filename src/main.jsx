import { render } from 'preact'
import './styles.css'
import { App } from './app.jsx'
import { createStore, capacitorAdapter, localStorageAdapter, memoryAdapter } from './lib/storage.js'
import { migrate, isNewer, emptyDoc } from './lib/model.js'
import { dayOf } from './lib/dates.js'
import { isNative, onBackground } from './lib/platform.js'

// Dynamic Type: iOS sets the root size from the user's text size; keep it between 16 and 24 px so
// the layout holds at the largest accessibility sizes.
function capTextSize() {
  const root = document.documentElement
  root.style.fontSize = ''
  const px = parseFloat(getComputedStyle(root).fontSize) || 16
  if (px < 16 || px > 24) root.style.fontSize = Math.min(24, Math.max(16, px)) + 'px'
}

// Keep bottom sheets above the on-screen keyboard (fixed elements otherwise sit behind it).
function trackKeyboard() {
  const vv = window.visualViewport
  if (!vv) return
  const set = () => {
    const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    document.documentElement.style.setProperty('--kb', (kb > 80 ? kb : 0) + 'px')
  }
  vv.addEventListener('resize', set)
  vv.addEventListener('scroll', set)
}

async function boot() {
  capTextSize()
  trackKeyboard()
  const q = new URLSearchParams(location.search)
  const now = q.get('now') ? new Date(q.get('now')) : null
  const demo = q.has('demo') || q.has('onboarding')
  const today = dayOf(now || new Date(), 4)
  let adapter
  if (demo) adapter = memoryAdapter()
  else if (isNative()) adapter = await capacitorAdapter()
  else adapter = localStorageAdapter()
  const store = createStore(adapter, { onError: e => console.error('Fuel save failed:', e) })
  let doc, readOnly = false
  if (q.has('onboarding')) doc = emptyDoc(today)
  else if (q.has('demo')) {
    const { demoDoc } = await import('./lib/demo.js')
    doc = demoDoc(today, now || new Date())
  } else {
    const { raw } = await store.load()
    if (raw && isNewer(raw)) { doc = raw; readOnly = true; store.setReadOnly(true) } else doc = migrate(raw, today)
  }
  if (q.get('theme')) doc.settings = { ...(doc.settings || {}), theme: q.get('theme') }
  onBackground(() => store.flush())
  const initial = { tab: q.get('tab') || undefined, now: now || undefined }
  if (q.get('chat') === 'demo') {
    const { demoChat } = await import('./lib/demo-chat.js')
    Object.assign(initial, demoChat(doc, today))
  }
  render(<App initialDoc={doc} store={store} readOnly={readOnly} initial={initial} />, document.getElementById('app'))
}

boot()
