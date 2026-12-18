// Stub of the shared OssAI plugin (AI_CONTRACT.md section 3). JS only: every call reports that no
// AI engine is available, so the app shows "Get AI Engine" and its offline quick commands.
// The real Capacitor plugin (Apple Intelligence / llama.cpp, Apple Vision OCR) replaces this folder.
const unavailable = () => Promise.reject(new Error('AI is not available in this build'))

export const OssAI = {
  status: async () => ({ available: false, engine: 'none', reason: 'AI plugin not installed', shared: false }),
  generate: unavailable,
  ocr: unavailable,
  openEngine: async () => {
    try { window.open('ossaiengine://', '_blank') } catch { /* not in a browser */ }
  },
  listInstalled: async () => ({ models: [] }),
  download: unavailable,
  cancelDownload: async () => {},
  activate: unavailable,
  remove: unavailable,
  getPrefs: async () => ({ mode: 'auto' }),
  setPrefs: async () => {},
  deviceInfo: async () => ({ ramGB: 0, freeDiskGB: 0, iosVersion: '', model: '' }),
  addListener: async () => ({ remove: async () => {} })
}

export default OssAI
