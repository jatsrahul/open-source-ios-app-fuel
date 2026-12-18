// Clicks through the built web app headlessly and fails on any page error.
//   npm run build && node scripts/ui-smoke.mjs
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import assert from 'node:assert/strict'

const { chromium } = await import('playwright').catch(async () => {
  const { createRequire } = await import('node:module')
  return createRequire(process.env.PLAYWRIGHT_MODULE || import.meta.url)('playwright')
})
const dist = new URL('../dist/', import.meta.url).pathname
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  try { const b = await readFile(join(dist, p === '/' ? 'index.html' : p)); res.writeHead(200, { 'content-type': types[extname(p)] || 'text/html' }); res.end(b) } catch { res.writeHead(404); res.end() }
}).listen(0)
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, acceptDownloads: true })).newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
const step = async (name, fn) => { await fn(); await page.waitForTimeout(150); console.log('ok', name) }
const btn = n => page.getByRole('button', { name: n }).first()

// 1. real first run (localStorage), onboarding to the end
await page.goto(base, { waitUntil: 'networkidle' })
await step('onboarding', async () => {
  await btn('Get started').click()
  await page.getByLabel('Age').fill('32').catch(() => {})
  for (let i = 0; i < 4; i++) await btn('Continue').click()
  await btn('Start using Fuel').click()
  await page.getByRole('heading', { name: 'Today', exact: true }).waitFor()
})
await step('quick command tea + apply + undo', async () => {
  await btn(/Chat: ask or log/).click()
  await page.getByLabel('Message').fill('tea')
  await btn('Send').click()
  await btn('Apply').click()
  await page.getByText('Applied').waitFor()
  await btn('Undo').click()
  await page.getByText('Undone').waitFor()
})
await step('quick command several things', async () => {
  await page.getByLabel('Message').fill('2 rotis and dal, water 500 ml')
  await btn('Send').click()
  await btn('Apply').click()
  await page.getByText('Applied').last().waitFor()
})
await step('no-AI message shows Get AI Engine', async () => {
  await page.getByLabel('Message').fill('start tracking steps from today')
  await btn('Send').click()
  await btn('Get AI Engine').waitFor()
  await btn('Close').click()
})
await step('today shows the food', async () => {
  await page.getByText('Roti').first().waitFor()
  const t = await page.locator('.timeline').innerText()
  assert.match(t, /Dal/)
})
await step('tap water +250', async () => { await btn('Add Glass 250 ml').click(); await page.getByText('Added 250 ml to Water today').waitFor() })
await step('edit a food', async () => {
  await page.locator('.timeline .list-row', { hasText: 'Dal' }).click()
  await page.getByRole('dialog').getByText('Servings').waitFor()
  await btn('Save').click()
})
await step('label scan (paste)', async () => {
  await btn('Scan a nutrition label').click()
  await btn('Type or paste label text instead').click()
  await page.getByLabel('Label text').fill('Per 100 g\nEnergy 400 kcal\nProtein 20 g\nCarbohydrate 50 g\nFat 13 g\nServing size 40 g')
  await btn('Read these numbers').click()
  await page.getByPlaceholder('e.g. Protein bar').fill('Granola bar')
  await btn(/Log.*remember/).click()
  await page.getByText('Granola bar').first().waitFor()
})
await step('trends', async () => { await page.getByRole('tab', { name: 'Trends' }).click(); await page.getByText('Protein vs target').waitFor() })
await step('trackers + detail + new tracker', async () => {
  await page.getByRole('tab', { name: 'Trackers' }).click()
  await page.locator('.list-row', { hasText: 'Water' }).click()
  await page.getByText('History').waitFor()
  await btn('Back to trackers').click()
  await btn('New tracker').click()
  await page.getByPlaceholder('e.g. Steps, Pushups, Screen time').fill('Pushups')
  await btn('Start tracking').click()
  await page.locator('.list-row', { hasText: 'Pushups' }).waitFor()
})
await step('foods library', async () => {
  await page.getByRole('tab', { name: 'Foods' }).click()
  await page.locator('.list-row', { hasText: 'Granola bar' }).click()
  await btn(/Log now/).click()
})
await step('settings + export', async () => {
  await page.getByRole('tab', { name: 'Settings' }).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), btn('Backup (JSON)').click()])
  const path = await dl.path()
  const json = JSON.parse(await readFile(path, 'utf8'))
  assert.equal(json.app, 'Fuel')
  assert.ok(json.days && Object.keys(json.foods).length >= 3)
})
await step('data survives a reload', async () => {
  await page.waitForTimeout(600)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByText('Roti').first().waitFor()
})
await step('dark demo renders', async () => {
  await page.goto(base + '?demo=1&theme=dark&tab=trends', { waitUntil: 'networkidle' })
  await page.getByText('Protein vs target').waitFor()
})
await browser.close(); server.close()
if (errors.length) { console.error('PAGE ERRORS:\n' + [...new Set(errors)].join('\n')); process.exit(1) }
console.log('UI smoke passed')
