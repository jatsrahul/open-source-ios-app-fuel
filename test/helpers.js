import { emptyDoc, trackerFromTemplate } from '../src/lib/model.js'

export const TODAY = '2026-12-18'
export const NOW = new Date(2026, 11, 18, 20, 30) // 8:30 pm
export const ctx = (extra = {}) => ({ today: TODAY, now: NOW, startHour: 4, ...extra })

/** A document with the common trackers switched on from 1 Dec. */
export function sampleDoc(from = '2026-12-01') {
  const d = emptyDoc(from)
  d.trackers[0].periods[0].start = from
  for (const k of ['water', 'weight', 'sleep', 'workout', 'supplements', 'cigarettes', 'caffeine']) d.trackers.push(trackerFromTemplate(k, from))
  d.profile = { ...d.profile, age: 30, sex: 'male', heightCm: 175, weightKg: 75, activity: 'light', goal: 'recomp', diet: 'veg', workoutDays: [1, 3, 5], onboarded: true }
  return d
}
