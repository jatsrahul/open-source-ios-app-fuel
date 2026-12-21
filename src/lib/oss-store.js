// Open Source App Store: checks the store's feed for a newer version of Fuel and hands the update
// to SideStore or LiveContainer. One small JSON file is read once per app start; nothing from the
// phone is ever sent. (Same behaviour as the Gym app's store card.)
export const STORE_SOURCE = 'https://jatsrahul.github.io/open-source-app-store/source.json'
export const STORE_BUNDLE_ID = 'io.github.jatsrahul.oss.fuel'
export const STORE_PAGE = 'https://jatsrahul.github.io/open-source-app-store/'

export function compareSemver(a, b) {
  const pa = String(a).replace(/^v/, '').split('+')[0].split('-')[0].split('.').map(Number)
  const pb = String(b).replace(/^v/, '').split('+')[0].split('-')[0].split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0)
    if (diff > 0) return 1
    if (diff < 0) return -1
  }
  return 0
}

/** The newest version of `bundleId` in an AltStore/SideStore source feed, or null. */
export function latestFromFeed(feed, bundleId) {
  const app = (feed && Array.isArray(feed.apps) ? feed.apps : []).find(a => a && a.bundleIdentifier === bundleId)
  if (!app) return null
  const v = (Array.isArray(app.versions) && app.versions[0]) ||
    (app.version ? { version: app.version, downloadURL: app.downloadURL, localizedDescription: app.versionDescription } : null)
  if (!v || !v.version) return null
  return { version: String(v.version), notes: v.localizedDescription || '', ipa: v.downloadURL || null }
}

/** Where an update can be installed from. Apps install only inside LiveContainer (with the .ipa);
 *  the store page is the fallback. `sidestore` is kept for older callers and is not offered. */
export function updateLinks(ipa, page = STORE_PAGE) {
  return {
    sidestore: 'sidestore://',
    livecontainer: ipa ? 'livecontainer://install?url=' + encodeURIComponent(ipa) : null,
    ipa: ipa || null,
    page: page || null
  }
}

/** Resolves to { version, notes, ipa, links } when the store has a newer version, else null. */
export async function checkStore(current, fetchImpl) {
  const running = current || (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0')
  const get = fetchImpl || fetch
  const url = STORE_SOURCE + '?t=' + Date.now()
  const res = await get(url, { cache: 'no-store' })
  if (!res || !res.ok) return null
  const latest = latestFromFeed(await res.json(), STORE_BUNDLE_ID)
  if (!latest || compareSemver(latest.version, running) <= 0) return null
  return { ...latest, links: updateLinks(latest.ipa) }
}
