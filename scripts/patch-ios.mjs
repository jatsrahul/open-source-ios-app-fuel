// Applies Fuel's iOS settings to the Capacitor project (idempotent). Run after `npx cap add ios`;
// oss/build-ipa.sh runs it before every build.
//   node scripts/patch-ios.mjs
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const root = new URL('../', import.meta.url).pathname
const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'))
const app = JSON.parse(readFileSync(root + 'oss/app.json', 'utf8'))
const MIN = app.minOSVersion || '15.5'
const ios = root + 'ios/App/'
if (!existsSync(ios)) { console.error('ios/ is missing: run npx cap add ios --packagemanager CocoaPods'); process.exit(1) }

// Podfile + project: deployment target, bundle id, version
let pod = readFileSync(ios + 'Podfile', 'utf8')
pod = pod.replace(/platform :ios, '[\d.]+'/, `platform :ios, '${MIN}'`)
writeFileSync(ios + 'Podfile', pod)
let pbx = readFileSync(ios + 'App.xcodeproj/project.pbxproj', 'utf8')
pbx = pbx.replace(/IPHONEOS_DEPLOYMENT_TARGET = [\d.]+;/g, `IPHONEOS_DEPLOYMENT_TARGET = ${MIN};`)
  .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${app.bundleIdentifier};`)
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${pkg.version};`)
  .replace(/TARGETED_DEVICE_FAMILY = "?[\d,]+"?;/g, 'TARGETED_DEVICE_FAMILY = 1;')
writeFileSync(ios + 'App.xcodeproj/project.pbxproj', pbx)

// Info.plist keys
const plistPath = ios + 'App/Info.plist'
let plist = readFileSync(plistPath, 'utf8')
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
/** Replace (or add) a top-level key's value, matching nested <array>/<dict> tags properly. */
function valueEnd(str, start) {
  const m = /<(\w+)(\/?)>/y
  m.lastIndex = start
  const open = m.exec(str)
  if (!open) throw new Error('bad plist value at ' + start)
  if (open[2] === '/') return m.lastIndex
  const tag = open[1]
  const re = new RegExp(`<(/?)${tag}(/?)>`, 'g')
  re.lastIndex = m.lastIndex
  let depth = 1, t
  while ((t = re.exec(str))) {
    if (t[2] === '/') continue
    depth += t[1] ? -1 : 1
    if (!depth) return re.lastIndex
  }
  throw new Error('unbalanced plist')
}
const setKey = (key, xml) => {
  const k = plist.indexOf(`<key>${key}</key>`)
  if (k >= 0) {
    const vStart = plist.indexOf('<', k + `<key>${key}</key>`.length)
    const vEnd = valueEnd(plist, vStart)
    plist = plist.slice(0, k) + `<key>${key}</key>\n\t${xml}` + plist.slice(vEnd)
  } else {
    plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t${xml}\n</dict>\n</plist>\n`)
  }
}
setKey('CFBundleDisplayName', `<string>${esc(app.name)}</string>`)
setKey('NSCameraUsageDescription', `<string>${esc(app.privacy.NSCameraUsageDescription)}</string>`)
setKey('NSPhotoLibraryUsageDescription', `<string>${esc(app.privacy.NSPhotoLibraryUsageDescription)}</string>`)
setKey('CFBundleURLTypes', `<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>${app.bundleIdentifier}</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n\t\t\t\t<string>${app.urlScheme}</string>\n\t\t\t</array>\n\t\t</dict>\n\t</array>`)
setKey('LSApplicationQueriesSchemes', '<array>\n\t\t<string>ossaiengine</string>\n\t\t<string>sidestore</string>\n\t\t<string>livecontainer</string>\n\t</array>')
setKey('UIRequiredDeviceCapabilities', '<array>\n\t\t<string>arm64</string>\n\t</array>')
setKey('UISupportedInterfaceOrientations', '<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>')
setKey('ITSAppUsesNonExemptEncryption', '<false/>')
writeFileSync(plistPath, plist)

// App icon (1024 px, no alpha)
copyFileSync(root + 'oss/icon/icon-1024.png', ios + 'App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
for (const n of ['', '-1', '-2']) copyFileSync(root + 'oss/icon/splash-2732.png', ios + `App/Assets.xcassets/Splash.imageset/splash-2732x2732${n}.png`)
console.log(`iOS project patched: ${app.bundleIdentifier} ${pkg.version}, iOS ${MIN}`)
