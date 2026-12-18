import { useEffect, useState } from 'preact/hooks'
import { checkStore } from '../lib/oss-store.js'
import { isNative, openUrl } from '../lib/platform.js'

// When the Open Source App Store lists a newer Fuel, a card under the status bar offers it.
// "Update" opens SideStore, which installs it over this copy and keeps all data; "LiveContainer"
// hands the new .ipa to LiveContainer. "Later" hides the card until the next version.
const DISMISS_KEY = 'oss-store-dismissed-version'
const readDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) } catch { return null } }
const writeDismissed = v => { try { localStorage.setItem(DISMISS_KEY, v) } catch { /* storage off */ } }

export function StoreUpdateBanner({ hidden }) {
  const [update, setUpdate] = useState(null)
  useEffect(() => {
    if (!isNative()) return // the store only serves the iPhone app
    let gone = false
    checkStore().then(u => { if (!gone && u && readDismissed() !== u.version) setUpdate(u) }, () => {})
    return () => { gone = true }
  }, [])
  if (!update || hidden) return null
  const later = () => { writeDismissed(update.version); setUpdate(null) }
  return (
    <div class="banner" role="status" aria-live="polite">
      <div style={{ fontWeight: 700 }}>Update available: {update.version}</div>
      <div class="foot" style={{ marginTop: '2px' }}>Installing it keeps all your data on this phone.</div>
      <div class="row wrap" style={{ marginTop: '10px', gap: '8px' }}>
        <button class="btn primary small" onClick={() => openUrl(update.links.sidestore)}>Update</button>
        {update.links.livecontainer && <button class="btn small" onClick={() => openUrl(update.links.livecontainer)}>LiveContainer</button>}
        <button class="btn ghost small" onClick={later}>Later</button>
      </div>
    </div>
  )
}
