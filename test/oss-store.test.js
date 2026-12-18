import { describe, it, expect } from 'vitest'
import { checkStore, latestFromFeed, compareSemver, updateLinks, STORE_BUNDLE_ID } from '../src/lib/oss-store.js'

const feed = { apps: [{ bundleIdentifier: 'io.github.jatsrahul.oss.gym', versions: [{ version: '9.9.9' }] },
  { bundleIdentifier: STORE_BUNDLE_ID, versions: [{ version: '0.2.0', downloadURL: 'https://example.org/fuel-0.2.0.ipa', localizedDescription: 'Faster charts' }] }] }
const fetchOk = body => async () => ({ ok: true, json: async () => body })

describe('store update check', () => {
  it('finds this app in the feed', () => {
    expect(latestFromFeed(feed, STORE_BUNDLE_ID)).toEqual({ version: '0.2.0', notes: 'Faster charts', ipa: 'https://example.org/fuel-0.2.0.ipa' })
    expect(latestFromFeed({}, STORE_BUNDLE_ID)).toBe(null)
  })
  it('offers SideStore and LiveContainer only when newer', async () => {
    const u = await checkStore('0.1.0', fetchOk(feed))
    expect(u.links.sidestore).toBe('sidestore://')
    expect(u.links.livecontainer).toBe('livecontainer://install?url=' + encodeURIComponent('https://example.org/fuel-0.2.0.ipa'))
    expect(await checkStore('0.2.0', fetchOk(feed))).toBe(null)
    expect(await checkStore('0.1.0', async () => ({ ok: false }))).toBe(null)
    expect(updateLinks(null).livecontainer).toBe(null)
    expect(compareSemver('1.10.0', '1.9.9')).toBe(1)
  })
})
