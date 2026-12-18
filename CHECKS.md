# Checks — Fuel 0.1.0

Run on 18 Dec 2026, before any push. No GitHub Actions were used.

## 1. Local (Linux, Node 22.23.5, npm 10.9.9)

| Check | Result |
|---|---|
| `npm ci` (fresh, no node_modules) | OK, 207 packages |
| `npx vitest run` | **11 files, 89 tests passed** |
| `npx vite build` | OK (JS 194.6 kB, 66.5 kB gzip; CSS 17 kB; fonts 76 kB) |
| `npm run tools` → `oss/tools.json` | 14 tools, file unchanged (also asserted by a unit test) |
| `shellcheck oss/build-ipa.sh` (ShellCheck 0.12.0) | clean |
| `bash -n oss/build-ipa.sh` | OK |
| `node scripts/patch-ios.mjs` twice | idempotent; Info.plist parses (plistlib) with display name Fuel, URL scheme `ossfuel`, camera/photo descriptions, portrait, arm64 |
| `node scripts/ui-smoke.mjs` (Playwright + Chromium, 390×844) | **passed**: onboarding → quick command “tea” Apply + Undo → “2 rotis and dal, water 500 ml” → no-AI card with Get AI Engine → water +250 tap → edit a food → label scan (pasted text) log + remember → Trends → tracker detail + new tracker → Foods log → Settings JSON backup download (validated) → reload keeps data → dark demo; no page or console errors |
| `node scripts/screenshots.mjs` | 15 screenshots in `oss/screenshots/`, no page errors |

## 2. Cloudflare code runner (personal gateway, `code.run`, size big, fresh Linux container)

The repository (without node_modules, dist, ios/App/App/public, oss/dist, oss/screenshots) was sent
as a base64 tarball inside the bash script (sha256 prefix of the tarball: `b739d375897a9f3d`).

```
== env            Linux x86_64, node v22.23.4, npm 10.9.9
== npm ci         exit 0
== vitest         Test Files 11 passed (11) · Tests 89 passed (89) · exit 0
== vite build     ✓ built in 4.12s · dist/assets/index-CxUI4N4x.js 194.56 kB (same hash as the local build) · exit 0
== tools.json     14 tools, unchanged
== shellcheck     ShellCheck 0.12.0 · SHELLCHECK_OK · bash -n OK
== patch-ios      idempotent
[exit 0]
```

## Test coverage by area

| File | Tests | Covers |
|---|---|---|
| test/model.test.js | 15 | day boundary, names, tracker lookup, migration/repair, newer-schema guard, idempotence, start/stop never rewrites past days, restart periods, day values per kind |
| test/targets.test.js | 8 | Mifflin-St Jeor, protein g/kg per goal, training/rest/leg days, overrides, empty profile, per-day workout + latest weight |
| test/tools.test.js | 18 | tool list + descriptions, tools.json freshness, prompt size, `say()`, every handler (log_food, log_tracker, start/stop_tracker, edit/delete_entry, remember_food, log_weight/sleep/workout, mark_day, set_goal, show_chart/summary), dry-run preview |
| test/quick.test.js | 8 | offline commands: foods, memory, cigarettes + variants, water units, weight, sleep, workouts, day states, caffeine, supplements, custom trackers, multi-part + “yesterday”, fall-through to AI |
| test/label.test.js | 9 | Indian two-column + %RDA, per-100 g only, US Nutrition Facts, OCR noise, per-100 ml drink, kJ-only, serving-first columns, missing energy, garbage, servings → item |
| test/foods.test.js | 8 | database sanity (macros vs kcal), basics present, learning, “my usual shake”, resolve order, ranking by frequency/time, slot guess, search |
| test/importer.test.js | 5 | older tracker export → Fuel (meals, water ml/glasses, cigarettes split + note, caffeine, weight, sleep, workout, supplements, nicotine replacement, vitamin C, day states, profile), re-import no duplicates, Fuel backup restore, newer backup refused, CSV |
| test/chat.test.js | 8 | fake AI: valid action → confirm → apply → undo; invalid actions dropped; non-JSON retried then reported; show_* ordering; quick commands bypass AI; no-AI path; engine failure; remembered foods in the prompt |
| test/storage.test.js | 5 | debounced atomic save + backup, failed write keeps old file, load from tmp/backup, read-only mode, localStorage adapter |
| test/stats.test.js | 3 | series, rolling average, summary lines, streaks, best/worst, notes, month heat-map |
| test/oss-store.test.js | 2 | store feed lookup, update links, semver |

## Not checked here

- `oss/build-ipa.sh` itself needs macOS + Xcode + CocoaPods; it was linted, not executed. `pod install`
  was skipped by `npx cap add ios` on Linux.
- On-device behaviour (WKWebView on iOS 15.5–26, camera, Apple Vision OCR, the real `OssAI` plugin).
