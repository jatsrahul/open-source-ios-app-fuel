// Saving the document. On the phone: the app's Data directory via @capacitor/filesystem; in a
// browser: localStorage. Saves are debounced and atomic: write fuel.tmp.json, read it back and
// check it parses, move the current file to fuel.bak.json, then move tmp into place. Loading tries
// the main file, then tmp, then the backup, so a bad or interrupted write never loses data.
const MAIN = 'fuel.json', TMP = 'fuel.tmp.json', BAK = 'fuel.bak.json'

export function memoryAdapter(init = {}) {
  const files = { ...init }
  return {
    files,
    async read(n) { return n in files ? files[n] : null },
    async write(n, s) { files[n] = s },
    async remove(n) { delete files[n] },
    async rename(a, b) { if (!(a in files)) throw new Error('missing ' + a); files[b] = files[a]; delete files[a] }
  }
}

export function localStorageAdapter(ls = globalThis.localStorage, prefix = 'fuel:') {
  return {
    async read(n) { return ls.getItem(prefix + n) },
    async write(n, s) { ls.setItem(prefix + n, s) },
    async remove(n) { ls.removeItem(prefix + n) },
    async rename(a, b) {
      const v = ls.getItem(prefix + a)
      if (v == null) throw new Error('missing ' + a)
      ls.setItem(prefix + b, v); ls.removeItem(prefix + a)
    }
  }
}

export async function capacitorAdapter() {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const dir = Directory.Data
  const quiet = p => p.catch(() => {})
  return {
    async read(n) {
      try { return (await Filesystem.readFile({ path: n, directory: dir, encoding: Encoding.UTF8 })).data } catch { return null }
    },
    async write(n, s) { await Filesystem.writeFile({ path: n, directory: dir, data: s, encoding: Encoding.UTF8, recursive: true }) },
    async remove(n) { await quiet(Filesystem.deleteFile({ path: n, directory: dir })) },
    async rename(a, b) { await Filesystem.rename({ from: a, to: b, directory: dir, toDirectory: dir }) }
  }
}

function parse(s) {
  if (typeof s !== 'string' || !s.trim()) return null
  try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null } catch { return null }
}

export function createStore(adapter, { debounceMs = 400, onError = () => {} } = {}) {
  let timer = null, pending = null, chain = Promise.resolve(), readOnly = false

  async function load() {
    for (const n of [MAIN, TMP, BAK]) {
      const o = parse(await adapter.read(n))
      if (o) return { raw: o, from: n }
    }
    return { raw: null, from: null }
  }

  async function writeNow(doc) {
    if (readOnly) return
    const s = JSON.stringify(doc)
    await adapter.write(TMP, s)
    if (!parse(await adapter.read(TMP))) throw new Error('Save check failed; previous data kept.')
    const cur = await adapter.read(MAIN)
    if (cur != null) {
      await adapter.remove(BAK)
      await adapter.rename(MAIN, BAK)
    }
    await adapter.rename(TMP, MAIN)
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = null }
    if (!pending) return chain
    const doc = pending
    pending = null
    chain = chain.then(() => writeNow(doc)).catch(e => onError(e))
    return chain
  }

  function save(doc) {
    pending = doc
    if (timer) clearTimeout(timer)
    timer = setTimeout(flush, debounceMs)
  }

  return { load, save, flush, setReadOnly(v) { readOnly = !!v }, get readOnly() { return readOnly } }
}
