// Phone/browser helpers: files out (share sheet), files in, camera, links. Nothing is uploaded.
import { Capacitor } from '@capacitor/core'

export const isNative = () => { try { return Capacitor.isNativePlatform() } catch { return false } }

/** Share a text file through the iOS share sheet (Save to Files, AirDrop...), or download on the web. */
export async function shareFile(name, text, mime = 'application/json') {
  if (isNative()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const { Share } = await import('@capacitor/share')
    const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: name, files: [r.uri] })
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Let the user pick a file; resolves to its text (or null if cancelled). */
export function pickTextFile(accept = '.json,application/json') {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = accept
    input.onchange = () => {
      const f = input.files && input.files[0]
      if (!f) return resolve(null)
      const r = new FileReader()
      r.onload = () => resolve(String(r.result || ''))
      r.onerror = () => resolve(null)
      r.readAsText(f)
    }
    input.click()
  })
}

/** A photo as base64 (camera or library). */
export async function takePhoto() {
  if (isNative()) {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera')
    const p = await Camera.getPhoto({ resultType: CameraResultType.Base64, source: CameraSource.Prompt, quality: 85, width: 2000, correctOrientation: true })
    return p.base64String || null
  }
  const text = await new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = 'image/*'
    input.onchange = () => {
      const f = input.files && input.files[0]
      if (!f) return resolve(null)
      const r = new FileReader()
      r.onload = () => resolve(String(r.result || ''))
      r.readAsDataURL(f)
    }
    input.click()
  })
  return text ? text.split(',')[1] : null
}

export function openUrl(url) {
  if (url) window.open(url, '_blank', 'noopener')
}

/** Run `fn` when the app goes to the background (save now). */
export async function onBackground(fn) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') fn() })
  window.addEventListener('pagehide', fn)
  if (isNative()) {
    try {
      const { App } = await import('@capacitor/app')
      App.addListener('pause', fn)
    } catch { /* plugin missing in a dev build */ }
  }
}
