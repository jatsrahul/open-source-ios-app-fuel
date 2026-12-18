// One chat turn: quick commands first (instant, offline), then the on-device AI through
// oss-ai-core's ask(). Returns proposed actions; nothing is applied here. The UI shows a confirm
// card (previewActions), applies on "Apply" (applyActions) and keeps an Undo.
import { ask } from './oss-ai-core.js'
import { TOOLS, READ_ONLY } from './tools-def.js'
import { parseQuick } from './quick.js'
import { memoryLine } from './foods.js'
import { parseIso } from './dates.js'

export const APP_NAME = 'Fuel'

/** AI status that never throws. */
export async function aiStatus(ai) {
  try {
    const s = await ai.status()
    return s && typeof s === 'object' ? s : { available: false, engine: 'none' }
  } catch (e) {
    return { available: false, engine: 'none', reason: String(e && e.message || e) }
  }
}

/**
 * @param {{text:string, doc:object, ai:object, status:object, today:string, now:Date, context?:string}} o
 * @returns {Promise<{source:'quick'|'ai'|'none', reply:string, actions:Array, errors:Array, unavailable?:boolean, engine?:string}>}
 */
export async function chatTurn({ text, doc, ai, status, today, now = new Date(), context }) {
  const msg = String(text || '').trim()
  if (!msg) return { source: 'none', reply: '', actions: [], errors: [] }
  const quick = parseQuick(msg, doc, { today, now })
  if (quick) return { source: 'quick', reply: '', actions: quick.actions, errors: [] }
  if (!status || !status.available) {
    return {
      source: 'none', unavailable: true, actions: [], errors: [],
      reply: 'Chat needs the AI Engine app for that. Quick commands like “tea”, “2 cigarettes” or “water 500 ml” work without it.'
    }
  }
  try {
    const r = await ask(ai, {
      app: APP_NAME, tools: TOOLS, prompt: msg, context,
      memory: memoryLine(doc, now, today) || undefined,
      today: parseIso(today)
    })
    const readOnly = r.actions.filter(a => READ_ONLY.has(a.name))
    const writes = r.actions.filter(a => !READ_ONLY.has(a.name))
    let reply = r.reply || ''
    if (!r.actions.length && !reply) reply = r.errors[0] || 'I could not work that out. Try rephrasing.'
    return { source: 'ai', engine: r.engine, reply, actions: [...writes, ...readOnly], errors: r.errors || [] }
  } catch (e) {
    return { source: 'ai', reply: '', actions: [], errors: [`The AI could not answer (${(e && e.message) || 'error'}).`] }
  }
}
