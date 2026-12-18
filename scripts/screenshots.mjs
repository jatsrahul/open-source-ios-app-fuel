// Headless screenshots of the built web app at iPhone size (demo data, nothing saved).
//   npm run build && node scripts/screenshots.mjs [outDir]
// Needs Playwright with Chromium (PLAYWRIGHT_BROWSERS_PATH or `npx playwright install chromium`).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { mkdirSync } from 'node:fs'

const { chromium } = await import('playwright').catch(async () => {
  const { createRequire } = await import('node:module')
  const req = createRequire(process.env.PLAYWRIGHT_MODULE || import.meta.url)
  return req('playwright')
})

const dist = new URL('../dist/', import.meta.url).pathname
const out = process.argv[2] || new URL('../oss/screenshots/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' }
const server = createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  try {
    const body = await readFile(join(dist, p === '/' ? 'index.html' : p))
    res.writeHead(200, { 'content-type': types[extname(p)] || 'text/html' }); res.end(body)
  } catch { res.writeHead(404); res.end() }
}).listen(0)
const base = `http://127.0.0.1:${server.address().port}/`
const NOW = '2026-12-18T20:30:00'

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', e => errors.push(String(e)))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

async function shot(name, query, after) {
  await page.goto(base + '?' + query, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  if (after) await after()
  await page.waitForTimeout(350)
  await page.screenshot({ path: join(out, name + '.png') })
  console.log('saved', name)
}
const scroll = y => async () => { await page.evaluate(v => { const s = document.querySelector('.screen'); if (s) s.scrollTop = v }, y) }

await shot('01-onboarding', 'onboarding=1')
await shot('02-onboarding-trackers', 'onboarding=1', async () => {
  for (let i = 0; i < 4; i++) { await page.getByRole('button', { name: /Get started|Continue/ }).first().click(); await page.waitForTimeout(120) }
})
await shot('03-today', `demo=1&now=${NOW}`)
await shot('04-today-trackers', `demo=1&now=${NOW}`, scroll(760))
await shot('05-today-timeline', `demo=1&now=${NOW}`, scroll(1500))
await shot('06-chat-confirm', `demo=1&now=${NOW}&chat=demo`)
await shot('07-trends', `demo=1&now=${NOW}&tab=trends`)
await shot('08-trends-more', `demo=1&now=${NOW}&tab=trends`, scroll(900))
await shot('09-trends-calendar', `demo=1&now=${NOW}&tab=trends`, scroll(99999))
await shot('10-today-dark', `demo=1&now=${NOW}&theme=dark`)
await shot('11-trackers', `demo=1&now=${NOW}&tab=trackers`)
await shot('12-library', `demo=1&now=${NOW}&tab=library`)
await shot('13-settings', `demo=1&now=${NOW}&tab=settings`)
await shot('14-scan', `demo=1&now=${NOW}`, async () => {
  await page.getByRole('button', { name: 'Scan a nutrition label' }).first().click()
  await page.getByRole('button', { name: 'Type or paste label text instead' }).click()
  await page.getByLabel('Label text').fill('Serving Size: 1 Scoop (33 g)\nNutrient Per 100 g Per Serving (33 g) %RDA\nEnergy (kcal) 394 130 6.5%\nProtein (g) 78.8 26 52%\nCarbohydrate (g) 9.1 3\nTotal Fat (g) 5.2 1.7\nDietary Fibre (g) 0.5 0.2')
  await page.getByRole('button', { name: 'Read these numbers' }).click()
  await page.getByPlaceholder('e.g. Protein bar').fill('Whey protein')
})
await shot('15-chat-no-ai', `demo=1&now=${NOW}`, async () => {
  await page.getByRole('button', { name: /Chat: ask or log/ }).click()
  await page.getByLabel('Message').fill('start tracking steps from today')
  await page.getByRole('button', { name: 'Send' }).click()
})
await browser.close()
server.close()
if (errors.length) { console.log('PAGE ERRORS:\n' + [...new Set(errors)].join('\n')); process.exitCode = 1 }
