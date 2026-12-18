// Generic sample data for trying the web build and for screenshots (?demo=1). Never saved:
// demo mode keeps everything in memory. No real person's data.
import { emptyDoc, trackerFromTemplate, startTracker } from './model.js'
import { applyActions } from './actions.js'
import { addDays, lastDays } from './dates.js'

export function demoDoc(today, now) {
  let doc = emptyDoc(addDays(today, -45))
  doc.trackers[0].periods[0].start = addDays(today, -45)
  for (const k of ['water', 'weight', 'sleep', 'workout', 'supplements', 'cigarettes', 'caffeine']) {
    const t = trackerFromTemplate(k, addDays(today, -45))
    if (k === 'supplements') t.items = ['B12', 'Vitamin D', 'Probiotic']
    doc.trackers.push(t)
  }
  doc.profile = { ...doc.profile, age: 30, sex: 'male', heightCm: 175, weightKg: 76, activity: 'light', goal: 'recomp', diet: 'veg', workoutDays: [1, 3, 5], dayStartHour: 4, onboarded: true }
  let r = 7
  const rnd = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646 }
  const ctx = { today, now, startHour: 4, via: 'demo' }
  const days = lastDays(today, 42)
  days.forEach((date, i) => {
    const isToday = date === today
    const acts = []
    if (!isToday && rnd() < 0.08) { acts.push({ name: 'mark_day', args: { state: 'not_logged', date } }); doc = applyActions(doc, acts, ctx).doc; return }
    const food = [
      { at: '15:10', slot: 'Breakfast', items: [{ name: 'Oats with milk' }, { name: 'Banana' }] },
      { at: '16:30', slot: 'Evening', items: [{ name: 'Tea with milk & sugar' }] },
      { at: '17:40', slot: 'Pre-workout', items: [{ name: 'Roasted chana' }] },
      { at: '19:20', slot: 'Post-workout', items: [{ name: 'Whey protein', qty: rnd() < 0.4 ? 1 : 2 }, { name: 'High-protein double-toned milk' }] },
      { at: '22:15', slot: 'Dinner', items: [{ name: 'Roti', qty: 2 + Math.round(rnd() * 2) }, { name: 'Dal' }, { name: rnd() < 0.6 ? 'Paneer bhurji' : 'Soya chunks', qty: 1 }, { name: 'Greek yogurt' }] },
      { at: '00:40', slot: 'Before bed', items: [{ name: rnd() < 0.5 ? 'Buttermilk' : 'Tea with milk & sugar' }] }
    ]
    const upto = isToday ? 4 : food.length
    for (const f of food.slice(0, upto)) if (rnd() < 0.9) acts.push({ name: 'log_food', args: { items: f.items, slot: f.slot, date, time: f.at } })
    if (rnd() < 0.15 && !isToday) acts.push({ name: 'log_food', args: { items: [{ name: 'Samosa' }, { name: 'Tea with milk & sugar' }], slot: 'Snack', date, time: '18:30' } })
    acts.push({ name: 'log_tracker', args: { tracker: 'Water', amount: isToday ? 1250 : 1500 + Math.round(rnd() * 6) * 250, date, time: '14:30' } })
    const reg = Math.max(0, Math.round(4 - i / 14 + rnd() * 2 - 1)), small = Math.round(rnd() * 2)
    if (reg) acts.push({ name: 'log_tracker', args: { tracker: 'Cigarettes', amount: isToday ? 1 : reg, variant: 'regular', date, time: '17:00' } })
    if (small && !isToday) acts.push({ name: 'log_tracker', args: { tracker: 'Cigarettes', amount: small, variant: 'small', date, time: '23:30' } })
    if (rnd() < 0.5) acts.push({ name: 'log_tracker', args: { tracker: 'Caffeine', variant: 'Coffee', date, time: '14:20' } })
    if (rnd() < 0.55 || isToday) acts.push({ name: 'log_weight', args: { kg: Math.round((77.2 - i * 0.03 + (rnd() - 0.5) * 0.6) * 10) / 10, date } })
    if (rnd() < 0.6) acts.push({ name: 'log_sleep', args: { bed: rnd() < 0.5 ? '05:30' : '06:10', wake: rnd() < 0.5 ? '13:30' : '14:00', date } })
    const wd = new Date(date).getDay()
    if ([1, 3, 5].includes(wd) || rnd() < 0.15) acts.push({ name: 'log_workout', args: { status: rnd() < 0.75 ? 'done' : rnd() < 0.5 ? 'partial' : 'skipped', type: ['Push', 'Pull', 'Legs'][i % 3], date } })
    for (const s of ['B12', 'Probiotic']) if (rnd() < 0.6) acts.push({ name: 'log_tracker', args: { tracker: 'Supplements', variant: s, date, time: '15:00' } })
    if (!isToday && rnd() < 0.6) acts.push({ name: 'mark_day', args: { state: 'closed', date } })
    doc = applyActions(doc, acts, ctx).doc
  })
  startTracker(doc, { name: 'Steps', kind: 'amount', unit: 'steps', goal: 8000 }, addDays(today, -10))
  doc.trackers.find(t => t.name === 'Steps').color = 'teal'
  doc = applyActions(doc, lastDays(today, 10).map((date, i) => ({ name: 'log_tracker', args: { tracker: 'Steps', amount: 4000 + Math.round(rnd() * 7000), date, time: '23:00' } })), ctx).doc
  doc.foods['whey shake'] = { key: 'whey shake', name: 'Whey shake', serving: '1 scoop + 250 ml skimmed milk', kcal: 205, protein: 32.5, carbs: 15, fat: 1.8, fibre: 0, count: 0, hours: Array(24).fill(0), slots: {}, pinned: true, aliases: ['my shake', 'usual shake'] }
  return doc
}
