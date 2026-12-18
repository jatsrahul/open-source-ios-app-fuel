import { describe, it, expect, vi } from 'vitest'
import { createStore, memoryAdapter, localStorageAdapter } from '../src/lib/storage.js'

describe('storage', () => {
  it('debounces and writes atomically with a backup', async () => {
    vi.useFakeTimers()
    const a = memoryAdapter()
    const s = createStore(a, { debounceMs: 100 })
    s.save({ v: 1 }); s.save({ v: 2 })
    expect(a.files['fuel.json']).toBeUndefined()
    await vi.advanceTimersByTimeAsync(150)
    await s.flush()
    expect(JSON.parse(a.files['fuel.json'])).toEqual({ v: 2 })
    s.save({ v: 3 }); await s.flush()
    expect(JSON.parse(a.files['fuel.json'])).toEqual({ v: 3 })
    expect(JSON.parse(a.files['fuel.bak.json'])).toEqual({ v: 2 })
    expect(a.files['fuel.tmp.json']).toBeUndefined()
    vi.useRealTimers()
  })
  it('a failed write keeps the previous file', async () => {
    const a = memoryAdapter({ 'fuel.json': '{"v":1}' })
    const orig = a.write
    a.write = async (n, s) => orig(n, s.slice(0, 5)) // truncated write
    const errors = []
    const s = createStore(a, { onError: e => errors.push(e) })
    s.save({ v: 2 }); await s.flush()
    expect(errors[0].message).toMatch(/Save check failed/)
    expect((await s.load()).raw).toEqual({ v: 1 })
  })
  it('loads from tmp or backup when the main file is broken or missing', async () => {
    expect((await createStore(memoryAdapter({ 'fuel.json': '{bad', 'fuel.bak.json': '{"v":1}' })).load())).toEqual({ raw: { v: 1 }, from: 'fuel.bak.json' })
    expect((await createStore(memoryAdapter({ 'fuel.tmp.json': '{"v":5}', 'fuel.bak.json': '{"v":4}' })).load()).raw).toEqual({ v: 5 })
    expect((await createStore(memoryAdapter()).load()).raw).toBe(null)
  })
  it('read-only mode never writes (document from a newer Fuel)', async () => {
    const a = memoryAdapter({ 'fuel.json': '{"schema":9}' })
    const s = createStore(a)
    s.setReadOnly(true)
    s.save({ schema: 1 }); await s.flush()
    expect(a.files['fuel.json']).toBe('{"schema":9}')
  })
  it('localStorage adapter', async () => {
    const m = new Map()
    const ls = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k) }
    const s = createStore(localStorageAdapter(ls))
    s.save({ ok: true }); await s.flush()
    expect(JSON.parse(m.get('fuel:fuel.json'))).toEqual({ ok: true })
  })
})
