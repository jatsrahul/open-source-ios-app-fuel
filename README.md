# Fuel

A free, chat-first daily tracker for iPhone: food and macros, water, weight, sleep, workouts,
supplements, cigarettes, caffeine, and any tracker you start by chatting. Part of the
**Open Source App Store**: installed with SideStore or LiveContainer, signed on the phone with your
own free Apple ID.

<p>
<img src="oss/screenshots/03-today.png" width="200" alt="Today: the plate rings and notes">
<img src="oss/screenshots/06-chat-confirm.png" width="200" alt="Chat with a confirm card">
<img src="oss/screenshots/07-trends.png" width="200" alt="Trends">
<img src="oss/screenshots/01-onboarding.png" width="200" alt="Onboarding">
</p>

## What it does

- **Chat on every screen.** The bar above the tab bar opens a conversation that knows which screen
  and day you are on. Say “tea”, “2 rotis and dal”, “+1 small cigarette”, “slept 1:30 to 9”,
  “start tracking steps from today” or “how was my week?”. Every change is shown first as a card
  (Apply / Edit / Cancel) and can be undone. Questions come back as chart and summary cards.
- **Quick commands work without AI.** A small offline parser handles the everyday things: foods
  you have logged before or that are in the database, cigarettes with variants, water in ml,
  litres or glasses, weight, sleep, workouts, supplements, day states, custom counters.
- **Scan a label.** Photo of a nutrition table → text read on the phone (Apple Vision) → a
  rule-based parser for Indian and international labels (kcal or kJ, per 100 g and/or per serving,
  %RDA columns ignored) → a card with a servings stepper → logged and remembered. No AI needed.
- **Food memory.** Every food you log is remembered with its nutrition, how often and when you eat
  it. Quick chips are ranked by frequency and time of day; the AI sees a short list so “my usual
  shake” works. Unknown foods are marked “estimate — tap to fix”.
- **Trackers you control.** Built-in templates plus any custom tracker (count, amount, checklist,
  minutes, notes) with units, goals (at least / at most) and variants. Starting or stopping a
  tracker never rewrites past days; stopped trackers keep their history and charts.
- **Targets.** Mifflin-St Jeor × activity, adjusted for your goal (recomp, cut, maintain, gain) and
  for training vs rest days (leg days get a little more carbohydrate); protein 1.6–2.0 g/kg.
  “My day starts at” (default 4 am) puts late-night snacks on the right day.
- **Trends.** Protein and calories against target, weight with a 7-day average, cigarettes by
  variant, caffeine, sleep, workouts, streaks, best and hardest days, and a month calendar of
  closed / logged / not-logged days. 14, 30 or 90 days.

## Privacy

Everything is stored only on your iPhone, in Fuel's own app storage (one JSON document, saved
atomically with a backup copy). No account, no server, no analytics. The only network request is a
check of the store's feed for a newer version of Fuel; nothing about you is sent. The AI runs on the
phone through the separate AI Engine app (Apple Intelligence, or one small open model shared by all
apps from the store). Export your data any time as JSON or CSV through the share sheet.

## AI

Fuel talks to the shared `OssAI` plugin (`oss/ai-plugin/`, see the store's AI contract). The app's
tools are declared in `src/lib/tools-def.js`; `npm run tools` writes them to `oss/tools.json`, which
the AI Engine's training pipeline downloads. The checked-in `oss/ai-plugin` is a JavaScript-only
placeholder that reports “no AI”; the real plugin replaces that folder.

## Build

Requirements: Node 20+ (22 recommended). For the iPhone app: macOS with Xcode and CocoaPods.

```sh
npm ci
npm test              # unit tests (vitest)
npm run build         # web build into dist/
npm run dev           # try it in a browser; add ?demo=1 for sample data (kept in memory only)
oss/build-ipa.sh      # macOS: unsigned .ipa in oss/dist/fuel-<version>.ipa
```

`oss/build-ipa.sh` installs, builds the web app, applies the iOS settings
(`scripts/patch-ios.mjs`: bundle id `io.github.jatsrahul.oss.fuel`, URL scheme `ossfuel`, iOS 16.4,
camera and photo descriptions, icon), runs `cap sync ios` and archives the App target without
signing. It writes `IPA`, `VERSION` and `SLUG` to `$GITHUB_ENV` for the store's build workflow.
This repository has no workflows of its own.

Other scripts: `npm run foods` rebuilds `src/data/foods.json` from `scripts/src-data/foods.tsv`;
`npm run screenshots` and `npm run smoke` drive the built web app headlessly with Playwright.

## Project layout

```
src/lib/        data model, storage, targets, foods, tools + handlers, quick commands,
                label parser, import/export, stats, chat flow, oss-ai-core.js (shared)
src/ui/         charts (plate, bars, lines), chat sheet, scan sheet, bottom sheet, icons
src/screens/    Today, Trends, Trackers, Foods, Settings, Onboarding
src/data/       food database (227 common Indian and global foods, generic portions)
test/           vitest suites
oss/            app.json, build-ipa.sh, tools.json, icon, screenshots, ai-plugin placeholder
ios/            Capacitor 8 iOS project (CocoaPods)
```

## Importing older data

Settings → Import accepts a Fuel backup (restores it) or the export of the older single-page
tracker (`{days: {date: {meals, water, cigs, cigsRegular, cigsSmall, cigsNote, caffeine, weightKg,
sleep, workout, supps, nrt, vitC, notLogged, closed}}, profile}`), which is mapped into Fuel's
trackers. Importing the same file twice does not duplicate anything.

## Licences

- Fuel: MIT (see `LICENSE`).
- Fonts, bundled locally in `src/assets/fonts/` under the SIL Open Font License 1.1:
  **Bricolage Grotesque** (The Bricolage Grotesque Project Authors) and
  **Atkinson Hyperlegible** (Braille Institute of America). Licence texts:
  `src/assets/fonts/OFL-*.txt`.
- Preact (MIT), Capacitor and its plugins (MIT), Vite and Vitest (MIT, build only).
- The food database holds generic estimates for typical portions. It is not medical or dietary
  advice; scan the pack for exact values.
