/**
 * The platform's tones, under the names the shared Cyrix frame (AppFrame,
 * cyrix-nav-kit) imports them by.
 *
 * KPI's Tailwind theme does not carry the themed colour ramps Revive Lab
 * and My Task have, so the soft patch is the colour at 15% rather than its
 * -100 step: that reads as a tint on the light page and on the dark one.
 */
export type Tone = 'red' | 'amber' | 'sky' | 'indigo' | 'teal' | 'green' | 'violet' | 'orange' | 'rose' | 'slate' | 'blue' | 'cyan'

/** An icon on a soft patch of its colour. */
export const TONE_SOFT: Record<Tone, string> = {
  red: 'bg-cyrixRed-600/15 text-cyrixRed-600',
  amber: 'bg-amber-500/15 text-amber-600',
  sky: 'bg-sky-500/15 text-sky-600',
  indigo: 'bg-indigo-500/15 text-indigo-500',
  teal: 'bg-teal-500/15 text-teal-600',
  green: 'bg-emerald-500/15 text-emerald-600',
  violet: 'bg-violet-500/15 text-violet-500',
  orange: 'bg-orange-500/15 text-orange-600',
  rose: 'bg-rose-500/15 text-rose-600',
  slate: 'bg-slate-500/15 text-slate-500',
  blue: 'bg-blue-500/15 text-blue-600',
  cyan: 'bg-cyan-500/15 text-cyan-600',
}

/** An icon in its colour on a plain ground. */
export const TONE_TEXT: Record<Tone, string> = {
  red: 'text-cyrixRed-600',
  amber: 'text-amber-600',
  sky: 'text-sky-600',
  indigo: 'text-indigo-500',
  teal: 'text-teal-600',
  green: 'text-emerald-600',
  violet: 'text-violet-500',
  orange: 'text-orange-600',
  rose: 'text-rose-600',
  slate: 'text-slate-500',
  blue: 'text-blue-600',
  cyan: 'text-cyan-600',
}
