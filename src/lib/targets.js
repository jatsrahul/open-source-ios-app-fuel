// Daily targets. Calories from Mifflin-St Jeor x activity, adjusted for the goal and for training
// vs rest days (heavy leg days get a little more carbohydrate). Protein 1.6-2.0 g per kg.
import { weekday } from './dates.js'

export const ACTIVITY = {
  sedentary: { label: 'Mostly sitting', mult: 1.2 },
  light: { label: 'Lightly active', mult: 1.375 },
  moderate: { label: 'Moderately active', mult: 1.55 },
  active: { label: 'Very active', mult: 1.725 },
  athlete: { label: 'Athlete / physical job', mult: 1.9 }
}

export const GOALS = {
  recomp: { label: 'Recomp (lose fat, keep or gain muscle)', proteinPerKg: 2.0 },
  cut: { label: 'Lose weight', proteinPerKg: 2.0 },
  maintain: { label: 'Maintain', proteinPerKg: 1.6 },
  gain: { label: 'Gain muscle', proteinPerKg: 1.8 }
}

/** Basal metabolic rate (kcal/day). Sex unknown: the midpoint of the two formulas. */
export function bmr({ weightKg, heightCm, age, sex }) {
  const w = weightKg || 70, h = heightCm || 170, a = age || 30
  const s = sex === 'male' ? 5 : sex === 'female' ? -161 : -78
  return 10 * w + 6.25 * h - 5 * a + s
}

/** Is `iso` a training day for this profile (or does the day's workout entry say so)? */
export function isTrainingDay(profile, iso) {
  return (profile.workoutDays || []).includes(weekday(iso))
}

const r5 = n => Math.round(n / 5) * 5

/**
 * Targets for one day: { kcal, protein, carbs, fat, fibre, training, legDay }.
 * `opts.training` and `opts.legDay` override the weekly plan (e.g. from a logged workout).
 */
export function targetsFor(profile = {}, overrides = {}, opts = {}) {
  const w = profile.weightKg || 70
  const training = opts.training ?? false
  const legDay = !!opts.legDay
  const tdee = bmr(profile) * (ACTIVITY[profile.activity]?.mult || 1.375)
  const goal = profile.goal || 'recomp'
  let factor = { cut: 0.8, gain: 1.1, maintain: 1, recomp: 0.92 }[goal] ?? 1
  // training days a bit higher, rest days a bit lower; the week averages out near the goal
  factor += training ? (goal === 'cut' ? 0.03 : 0.05) : -0.03
  if (legDay) factor += 0.03
  let kcal = tdee * factor
  const protein = Math.round(w * (GOALS[goal]?.proteinPerKg || 1.8))
  const fat = Math.max(Math.round(w * 0.6), Math.round((kcal * 0.25) / 9))
  let carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4))
  kcal = protein * 4 + fat * 9 + carbs * 4
  const fibre = Math.max(20, Math.round((kcal / 1000) * 14))
  const out = { kcal: r5(kcal), protein, carbs, fat, fibre, training, legDay }
  for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fibre']) {
    if (Number.isFinite(overrides[k]) && overrides[k] > 0) out[k] = overrides[k]
  }
  return out
}

/** Targets for a date in the document: weekly plan, or what the day's workout entry says. */
export function targetsForDay(doc, iso) {
  const day = doc.days[iso]
  const w = day && day.entries.filter(e => e.t === 'workout').pop()
  let training = isTrainingDay(doc.profile, iso)
  let legDay = false
  if (w) {
    training = w.status === 'done' || w.status === 'partial'
    legDay = training && /leg|lower|squat/i.test(w.type || '')
  }
  const lastWeight = latestWeight(doc, iso)
  const profile = lastWeight ? { ...doc.profile, weightKg: lastWeight } : doc.profile
  return targetsFor(profile, doc.goals || {}, { training, legDay })
}

/** Most recent logged weight on or before a date, else the profile weight. */
export function latestWeight(doc, iso) {
  const days = Object.keys(doc.days).filter(d => d <= iso).sort().reverse()
  for (const d of days.slice(0, 120)) {
    const e = doc.days[d].entries.filter(x => x.t === 'weight' && Number.isFinite(x.amount)).pop()
    if (e) return e.amount
  }
  return doc.profile.weightKg || null
}
