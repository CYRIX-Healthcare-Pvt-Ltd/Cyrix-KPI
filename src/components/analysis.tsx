import type { CSSProperties, ReactNode } from 'react'
import { LegendLine } from '@/components/LegendCrest'
import { ChampionStage } from '@/components/ChampionStage'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import {
  TrendingUp, TrendingDown, Minus, AlertTriangle, Trophy, Users, Crown, ChevronRight,
} from 'lucide-react'
import {
  bandFor, isWeak, trendOf, bandScaleGradient, BAND_SCALE, WEAK_THRESHOLD,
  type Band, type BandShare,
} from '@/lib/bands'
import { ratingFor, ratingLabel } from '@/lib/rating'
import {
  SECTION_SHORT, JOB_ROLE_TOTAL, REMAINDER_TOTAL, ESMS_WEIGHT,
} from '@/lib/sections'
import type { KraAttainmentRow, WeakAreaRow, KraBenchmarkRow } from '@/types/db'

/** Built once — it is the same five stops on every hero on every screen. */
const SCALE = bandScaleGradient()

/**
 * A page header washed in the colour of the score it reports on.
 *
 * The tint is deliberately soft: the brand is the Cyrix black/blue/red,
 * and the score band is an accent on top of it, not a repaint.
 */
export function ScoreHeader({
  title,
  subtitle,
  score,
  scoreLabel = 'Average',
  children,
  legend,
  compact = false,
}: {
  title: string
  subtitle?: string
  score: number | null | undefined
  scoreLabel?: string
  children?: ReactNode
  /** Team rank 1 in the month being assessed: the header turns gold (the user, 10 Nov). */
  legend?: { month: string; of: number; team: string; play: boolean } | null
  /**
   * One slim band: name and count on the left, the score and its band on the right, no meter (My team, 14 Dec:
   * Joy sir called the top of it useless, the user asked to shorten it). Same colours as the full one.
   */
  compact?: boolean
}) {
  const band = bandFor(score)
  // The same 1-5 slab the rankings run on, so the hero and a leaderboard
  // can never disagree about what somebody's rating is.
  const rating = ratingFor(score)
  const pct = Math.max(0, Math.min(100, score ?? 0))
  const scale = SCALE

  return (
    <section
      className={clsx('relative overflow-hidden rounded-2xl bg-shade text-white', legend && 'lc-hero', legend?.play && 'lc-hero-play')}
      // The wash takes its colour from THIS header's band, not the page
      // tint. They diverge whenever a screen reports on someone other than
      // the reader — a team average, a report's year — and a green glow
      // behind an orange score reads as a bug, because it is one.
      style={band ? ({ '--hero-accent': band.hex.base } as CSSProperties) : undefined}
    >
      {/* Band-coloured light drifting from the top-right corner down toward
          the bottom-left and back. Two layers on different periods so they
          separate and rejoin, which stops the loop reading as a loop.

          Both layers size and position themselves as a share of this panel
          — see .score-aurora — so the composition holds on a tall phone
          card and a wide desktop letterbox alike. */}
      {band && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="score-aurora animate-score-drift" />
          <div className="score-aurora score-aurora-alt animate-score-drift-slow opacity-80" />
        </div>
      )}
      {legend && <ChampionStage play={legend.play} />}

      {/* Side by side once there is room, stacked before that.

          The score block kept text-right when it wrapped underneath the
          title, so its three lines aligned to a right edge of their own
          — one as wide as the widest of them — and every line above the
          score sat indented from the card's left margin while lining up
          with nothing. Left on a phone, right beside the title. */}
      <div className={compact
        ? 'relative flex items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5'
        : 'relative flex flex-wrap items-end justify-between gap-4 p-6 sm:gap-6 sm:p-7'}>
        <div className="min-w-0">
          {/* Rank 1: "Hello," gold and still, the name gold and shining (the user, 10 Nov: "always name is imp"). */}
          <h1 className={compact ? 'text-xl font-bold tracking-tight sm:text-2xl' : 'text-2xl font-bold tracking-tight sm:text-[28px]'}>
            {/* "Hello," a size under the name for everybody (the user, 10 Nov: "for all hello should be 20 px"). */}
            {typeof title === 'string' && title.includes(', ')
              ? <><span className={clsx('text-xl sm:text-2xl', legend && 'lc-gold-still')}>{title.slice(0, title.indexOf(', ') + 2)}</span><span className={clsx(legend && 'lc-gold-name')}>{title.slice(title.indexOf(', ') + 2)}</span></>
              : <span className={clsx(legend && 'lc-gold-name')}>{title}</span>}
          </h1>
          {subtitle && (
            <p className={clsx(compact ? 'mt-0.5' : 'mt-1.5', 'text-sm text-white/50')}>{subtitle}</p>
          )}
        </div>

        {score !== null && score !== undefined && band ? (
          <div className={compact ? 'shrink-0 text-right' : 'text-left sm:text-right'}>
            <p className={clsx(compact ? 'text-[10px]' : 'text-[11px]', 'font-semibold uppercase tracking-label text-white/40')}>
              {scoreLabel}
            </p>
            <p
              className={clsx(
                compact
                  ? 'mt-0.5 text-3xl font-bold leading-none tabular-nums sm:text-4xl'
                  : 'mt-1 text-5xl font-bold leading-none tabular-nums sm:text-6xl',
                legend ? 'lc-gold-num' : band.onDark.text,
              )}
            >
              {score.toFixed(1)}
              <span className={clsx('ml-1 font-medium text-white/30', compact ? 'text-sm' : 'text-lg')}>/100</span>
            </p>
            {/*
              The band, and the 1–5 rating beside it.

              Both, not one: the words are what people recognise on a
              screen, and the digit is what appraisal paperwork and the
              rankings are written in. Showing only the digit would make
              the hero speak a language the rest of the app does not;
              showing only the words leaves somebody working out their own
              rating from a slab table.

              Hairline divider and a lighter weight on the digit, so it
              reads as an annotation on the band rather than a second
              score competing with the 84.7 above it.
            */}
            <span
              className={clsx(
                compact ? 'mt-1.5' : 'mt-3',
                'inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-label',
                legend ? 'lc-gold-chip' : band.onDark.chip,
              )}
            >
              {/*
                The words come from the slab, not from BANDS.

                The two scales were set independently and they disagree:
                BANDS calls 90 Excellent and the slab calls it a 4, and
                calls 60 Good where the slab calls it a 2. Reading the
                label off BANDS and the digit off the slab put both on one
                chip, so it said "EXCELLENT 4/5" — a contradiction in four
                characters.

                Until the thresholds are reconciled, this chip speaks one
                language: management's, because that is the one the
                appraisal paperwork and the rankings use. The COLOUR still
                comes from BANDS, so at a boundary the tint can be one
                band out of step with the word. That is the small half of
                the mismatch and it is visible here in the harness.
              */}
              {legend && <Crown className="h-3.5 w-3.5" aria-hidden />}
              {rating === null ? band.label : ratingLabel(rating)}
              {rating !== null && (
                <>
                  <span className="h-2.5 w-px bg-current opacity-30" aria-hidden />
                  <span className="font-semibold tabular-nums opacity-90">
                    <span className="sr-only">Rating </span>{rating}<span className="opacity-50">/5</span>
                  </span>
                </>
              )}
            </span>
            {/* Team rank 1, in gold under the band (the user, 10 Nov). */}
            {legend && <LegendLine {...legend} />}
          </div>
        ) : (
          <div className={compact ? 'shrink-0 text-right' : 'text-left sm:text-right'}>
            <p className="text-[11px] font-semibold uppercase tracking-label text-white/40">
              {scoreLabel}
            </p>
            <p className={clsx('font-bold leading-none text-white/25', compact ? 'mt-0.5 text-3xl' : 'mt-1 text-5xl')}>—</p>
            <span className="mt-3 inline-flex rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-label text-white/50">
              Not Scored Yet
            </span>
          </div>
        )}
      </div>

      {/* Meter across the full width, with the band thresholds marked so
          the number has somewhere to sit rather than floating free.

          The track carries the whole scale, dimmed: red at the bottom
          through to green at the top. It used to be plain grey, so a
          green bar looked like the only colour the meter had, and people
          asked — reasonably — how they would ever know a low score looks
          different. Now the answer is on screen: the bar is bright over
          the part that is earned, and the rest of the scale it is sitting
          on stays visible behind it. */}
      {!compact && (
      <div className="relative px-6 pb-6 sm:px-7 sm:pb-7">
        <div className="relative h-1.5 overflow-hidden rounded-full bg-white/10">
          {/* The rest of the scale, dimmed — where this score could go. */}
          <div
            className="absolute inset-0 opacity-25"
            style={{ backgroundImage: scale }}
            aria-hidden
          />
          {band && (
            <div
              className="animate-score-reveal absolute inset-0 overflow-hidden rounded-full"
              style={{
                // The same gradient, full strength, laid out across the
                // whole track and clipped at the score. Clipped rather
                // than scaled: scaling would drag the band boundaries off
                // the tick marks that mark them.
                backgroundImage: scale,
                ['--fill-rest' as string]: `${100 - pct}%`,
                clipPath: 'inset(0 var(--fill-rest) 0 0)',
                transition: 'clip-path var(--dur-ui) var(--ease-out)',
              }}
            >
              {/* Light travelling along the earned part. */}
              <span className="animate-score-sweep absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
            </div>
          )}
          {/* Read off the same scale as the gradient, so a threshold and
              its tick mark cannot end up in different places. */}
          {BAND_SCALE.slice(1).map(({ band: b, from }) => (
            <span
              key={b.key}
              className="absolute inset-y-0 w-px bg-shade/60"
              style={{ left: `${from}%` }}
            />
          ))}
        </div>
        {/*
          Each name over the band it names.

          These were spread evenly with justify-between, and the bands
          are not even: Poor is forty points wide and Very Good is ten.
          So SATISFACTORY was printed at the quarter mark, which is deep
          inside Poor's red, and every label after it was wrong too. The
          legend was describing a scale the bar was not drawing.

          Centred on each band's own span now, with the last anchored to
          the right edge so it cannot hang off it.

          Gone entirely on a phone. The five names cannot fit where they
          belong — Very Good and Excellent share the last tenth of the
          width, about 30px, and need 120px between them — and nothing
          is lost by dropping them, because the band this score is in is
          already named on the chip beside the number. The bar keeps its
          colours and its tick marks either way.
        */}
        <div className="relative mt-2 hidden h-4 text-[10px] font-medium uppercase tracking-[0.02em] md:block">
          {BAND_SCALE.map(({ band: b, from, to }, i) => {
            const last = i === BAND_SCALE.length - 1
            return (
              <span
                key={b.key}
                className={clsx(
                  'absolute whitespace-nowrap transition-opacity',
                  !last && '-translate-x-1/2',
                  band?.key === b.key ? 'opacity-100' : 'opacity-40',
                )}
                style={{
                  color: b.hex.base,
                  ...(last ? { right: 0 } : { left: `${(from + to) / 2}%` }),
                }}
              >
                {b.label}
              </span>
            )
          })}
        </div>
      </div>
      )}

      {children && (
        <div className="relative border-t border-white/10 px-6 py-4 sm:px-7">
          {children}
        </div>
      )}
    </section>
  )
}

/**
 * Something is waiting on the person reading this. Deliberately loud —
 * black panel, red rule, red pulse — because the most common failure of
 * a KPI system is nobody noticing they are the bottleneck.
 */
export function ActionRequired({
  eyebrow = 'Action Required',
  title,
  body,
  to,
  onClick,
  expanded,
  cta,
}: {
  eyebrow?: ReactNode
  title: string
  body?: ReactNode
  /** Where the button goes. */
  to?: string
  /**
   * Instead of `to`, for a button that opens something on this screen —
   * My Team's list of people to choose from, when more than one is waiting.
   */
  onClick?: () => void
  /** With onClick: whether what it opens is open, for screen readers. */
  expanded?: boolean
  cta: string
}) {
  const ctaClass =
    'btn-press shrink-0 rounded-lg bg-surface px-6 py-3 text-center text-[12px] font-bold ' +
    'uppercase tracking-label text-ink-950 hover:bg-cyrixRed-600 hover:text-white'
  return (
    <div className="relative overflow-hidden rounded-xl bg-shade text-white">
      <span className="absolute inset-y-0 left-0 w-1 bg-cyrixRed-600" />
      {/*
        Stacked on a phone, side by side from 640px up.

        This was one flex row with flex-wrap, which does not do what it
        looks like it does: the button is shrink-0 and the text is flex-1,
        so flex-basis is 0 and the text has no width it can insist on. It
        never triggered a wrap — it just gave up its own width until the
        heading was breaking one word per line beside a button that had
        taken half a 375px screen. Wrapping needs a stated width to fail
        against, so the breakpoint states it instead.
      */}
      <div className="flex flex-col gap-4 p-5 pl-7 sm:flex-row sm:items-center sm:gap-5">
        <div className="flex min-w-0 flex-1 items-start gap-4">
          {/* Three pulses, then still. This panel stays until the work is
              done, so an infinite ping would put permanent motion in the
              corner of a screen someone reads every day — attention-getting
              once, noise thereafter.

              Aligned to the eyebrow rather than centred on the block: a
              marker for the whole card reads as deliberate at the top and
              as an accident when it is floating beside line three. */}
          <span className="relative mt-1 flex h-2.5 w-2.5 shrink-0">
            <span className="animate-alert-ping absolute inline-flex h-full w-full rounded-full bg-cyrixRed-600" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyrixRed-600" />
          </span>

          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-label text-cyrixRed-400">
              {eyebrow}
            </p>
            <p className="mt-1.5 text-lg font-semibold">{title}</p>
            {body && <div className="mt-1 text-sm text-white/60">{body}</div>}
          </div>
        </div>

        {/* Full width on a phone — a call to action the thumb can hit
            without aiming — and rounded like every other button in the
            app, which this one had never been. */}
        {onClick ? (
          <button type="button" onClick={onClick} aria-expanded={expanded} className={ctaClass}>
            {cta}
          </button>
        ) : (
          <Link to={to ?? '/'} className={ctaClass}>
            {cta}
          </Link>
        )}
      </div>
    </div>
  )
}

/**
 * ActionRequired in one slim row, the whole row the press (My team, 14 Dec: "can we short it?").
 * The same red edge and pulse, so it is still the thing on the screen that wants you.
 */
export function ActionBar({ title, body, to, cta }: { title: string; body?: ReactNode; to: string; cta: string }) {
  return (
    <Link
      to={to}
      className="btn-press group relative flex items-center gap-3 overflow-hidden rounded-xl bg-shade py-3 pl-5 pr-3 text-white sm:gap-4 sm:pr-4"
    >
      <span className="absolute inset-y-0 left-0 w-1 bg-cyrixRed-600" />
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="animate-alert-ping absolute inline-flex h-full w-full rounded-full bg-cyrixRed-600" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-cyrixRed-600" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold sm:text-base">{title}</p>
        {body && <p className="mt-0.5 line-clamp-2 text-xs text-white/60 sm:line-clamp-1 sm:text-sm">{body}</p>}
      </div>
      <span className="hidden shrink-0 rounded-lg bg-surface px-4 py-2 text-[11px] font-bold uppercase tracking-label text-ink-950 transition-colors group-hover:bg-cyrixRed-600 group-hover:text-white sm:inline-block">
        {cta}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-white/50 sm:hidden" aria-hidden />
    </Link>
  )
}

/**
 * What the team's total is actually made of.
 *
 * A team average of 77 can be a strong job role carried down by core
 * values or the reverse, and those are opposite conversations. The total
 * repeats the hero above it on purpose: without it the three shares have
 * nothing to be shares of, and the eye has to go back up to find it.
 *
 * Every figure is a percentage of its own band — see teamBandShare — so
 * they are comparable to each other and to the total, which is the one
 * thing raw points could never be.
 */
interface Tile {
  name: string
  /** The average mark, which is what people say out loud. */
  mark: number | null
  /** Its share of the band, which is the only comparable figure. */
  pct: number | null
  /** "of 80". Null total means the team has no single denominator. */
  outOf: string
}

export function TeamBands({
  share, label = 'Team average by band',
}: {
  share: BandShare
  label?: string
}) {
  /*
    Every figure here is a SHARE of its own band, not a raw mark, and the
    caption is the only thing that says so.

    "Core values 76.0% · of its weightage" was read as core values being
    scored out of a hundred, which contradicts the 20 marks everybody
    knows they are worth. It is 76% OF those 20 — 15.2 marks — and the
    caption has to be able to be multiplied out the way "of 80%" can.

    Core values is the awkward one because it is not a single number
    across a team: 20 normally, 15 for anyone carrying ESMS. So it names
    the range rather than retreating into "its weightage".
  */
  /*
    The mark first, the share underneath.

    "77.4% of 80%" is the right figure and the wrong headline: it asks a
    manager to multiply before they can see the number their KPI is
    actually written in, which is 80 + 20 = 100. So the big number is the
    mark — 61.9 of 80 — the way they would say it out loud.

    The share stays because it is the only thing that answers the
    question they opened this for. 61.9 against 15.2 says nothing about
    which band is weaker; 77.4% against 76.0% says it immediately, which
    is the entire reason this card is percentages and not points.

    Total carries no share of its own: it is already out of 100, so the
    mark and the percentage are the same number and printing both would
    just look like a mistake.
  */
  const tile = (
    name: string,
    mark: number | null,
    pct: number | null,
    outOf: number | null,
    fallbackOutOf?: string,
  ): Tile => ({
    name,
    mark,
    pct,
    outOf: outOf !== null ? `of ${outOf}` : fallbackOutOf ?? '',
  })

  const parts: Tile[] = [
    tile('Job role', share.marks.job, share.job, share.outOf.job ?? JOB_ROLE_TOTAL),
    ...(share.anyEsms
      ? [tile('ESMS', share.marks.esms, share.esms, share.outOf.esms ?? ESMS_WEIGHT)]
      : []),
    // A mixed team has no single denominator: 20 normally, 15 for anyone
    // carrying ESMS. Naming one would be wrong for half of them.
    tile('Core values', share.marks.core, share.core, share.outOf.core,
         `of ${REMAINDER_TOTAL - ESMS_WEIGHT}–${REMAINDER_TOTAL}`),
    tile('Total', share.marks.total, null, 100),
  ]

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink-800">{label}</h3>
        <p className="hidden text-xs text-ink-500 sm:block">
          {share.people === 0
            ? 'Nobody scored yet'
            : `Averaged across ${share.people} scored ${
                share.people === 1 ? 'person' : 'people'}`}
        </p>
      </div>

      {/* Two per row on a phone — four of these side by side at 375px
          leaves about 70px each, which a figure like 93.3% does not fit
          into. The odd one out takes the full row. */}
      <div className={clsx(
        'mt-3 grid grid-cols-2 gap-3 grid-pairs',
        parts.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3',
      )}>
        {parts.map(({ name, mark, pct, outOf }) => {
          // Coloured by the share, always — a mark of 15.2 is excellent
          // out of 20 and dreadful out of 80, so the points alone cannot
          // say which band they belong to.
          const band = bandFor(pct ?? mark)
          return (
            <div key={name} className="min-w-0">
              <p className="truncate text-[11px] font-medium uppercase tracking-label text-ink-400">
                {name}
              </p>
              <p className={clsx(
                'mt-1 text-xl font-bold tabular-nums sm:text-2xl',
                band ? band.accent : 'text-ink-300',
              )}>
                {mark === null ? '—' : mark.toFixed(1)}
                <span className="ml-1 text-xs font-medium text-ink-400">{outOf}</span>
              </p>
              <p className="mt-0.5 text-[11px] leading-tight text-ink-400">
                {pct === null ? ' ' : `${pct.toFixed(1)}% of it`}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function BandChip({ pct }: { pct: number | null | undefined }) {
  const band = bandFor(pct)
  if (!band) return <span className="text-ink-400">—</span>
  return <span className={clsx('badge', band.chip)}>{band.label}</span>
}

/**
 * Which way the last few months are going.
 *
 * Only ever shown somewhere that says what it is — the Trend column of
 * the team table, or beside a name in a list of scores. Never under the
 * hero meter: sitting directly below the band scale it read as a caption
 * explaining the bar, and nobody could tell what "Steady" was steady
 * about.
 *
 * Nothing at all with fewer than two months. There is no trend yet, and
 * saying so out loud fills the space with an apology instead of leaving
 * it empty — the number of months is already on screen everywhere this
 * appears.
 */
export function TrendChip({ scores }: { scores: Array<number | null> }) {
  const trend = trendOf(scores)
  if (!trend) return null

  const cfg = {
    up:   { Icon: TrendingUp,   cls: 'text-emerald-700',   text: `Improving +${trend.delta}` },
    down: { Icon: TrendingDown, cls: 'text-cyrixRed-700',  text: `Declining ${trend.delta}` },
    flat: { Icon: Minus,        cls: 'text-ink-500',       text: 'Steady' },
  }[trend.direction]

  return (
    <span className={clsx('inline-flex items-center gap-1 text-xs font-medium', cfg.cls)}>
      <cfg.Icon className="h-3.5 w-3.5" /> {cfg.text}
    </span>
  )
}

/**
 * Where someone is genuinely weak.
 *
 * Judged against the band scale, not against their own best row — a KRA
 * at 90% of its weightage is fine even if it is their lowest. Only rows
 * below Good are surfaced.
 */
export function WeakAreas({
  areas,
  attainment,
  benchmark,
  emptyMessage = 'Nothing below Good — all areas are on track.',
}: {
  areas: WeakAreaRow[]
  /**
   * Month-by-month readings, so an area that is still fine but heading
   * down can be named. "Every area is at Good or better" is true of
   * somebody whose best KRA has dropped twenty points in two months, and
   * it is the last thing they need to be told.
   */
  attainment?: KraAttainmentRow[]
  /**
   * Where you stand against people with the same KPI. An average and a
   * headcount from the server — see my_kra_benchmark(). Never a name.
   */
  benchmark?: KraBenchmarkRow[]
  emptyMessage?: string
}) {
  const weak = areas
    .filter(a => isWeak(a.avg_attainment_pct))
    .sort((a, b) => (a.avg_attainment_pct ?? 0) - (b.avg_attainment_pct ?? 0))

  // Falling but not yet weak. Excluded from the list above so nothing is
  // reported twice, and shown even when that list is empty.
  const slipping = fallingAreas(attainment ?? [])
    .filter(f => !weak.some(w => w.kra === f.kra))

  // Behind the people doing the same job. Five points is roughly a band
  // boundary at this scale; below that it is noise. Not repeated where
  // the area is already listed as weak or falling — one area, one line.
  const behind = (benchmark ?? [])
    .filter(b =>
      b.my_avg !== null && b.peer_avg !== null &&
      b.my_avg < b.peer_avg - 5 &&
      !weak.some(w => w.kra === b.kra) &&
      !slipping.some(f => f.kra === b.kra))
    .sort((a, b) => (a.my_avg! - a.peer_avg!) - (b.my_avg! - b.peer_avg!))

  if (weak.length === 0) {
    return (
      <div className="space-y-2">
        {slipping.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            <Trophy className="h-4 w-4 shrink-0" />
            {emptyMessage}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
            <Trophy className="h-4 w-4 shrink-0" />
            Nothing is below Good — but the areas below are heading down.
          </div>
        )}
        {slipping.map(f => <SlippingRow key={f.kra} {...f} />)}
        {behind.map(b => <BehindRow key={b.kra} {...b} />)}
      </div>
    )
  }

  return (
    <ul className="space-y-2">
      {slipping.map(f => <li key={f.kra}><SlippingRow {...f} /></li>)}
      {behind.map(b => <li key={b.kra}><BehindRow {...b} /></li>)}
      {weak.map(a => {
        const band = bandFor(a.avg_attainment_pct) as Band
        return (
          <li
            key={`${a.section}-${a.kra}`}
            className="flex items-center gap-3 rounded-lg border border-ink-200 p-3"
          >
            <AlertTriangle className={clsx('h-4 w-4 shrink-0', band.accent)} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink-900">{a.kra}</p>
              <p className="text-xs text-ink-500">
                {SECTION_SHORT[a.section] ?? a.section} · {a.months} month
                {a.months === 1 ? '' : 's'}
              </p>
            </div>
            <div className="text-right">
              <p className={clsx('text-sm font-semibold tabular-nums', band.accent)}>
                {a.avg_attainment_pct?.toFixed(0)}%
              </p>
              <p className="text-[11px] text-ink-400">Of weightage</p>
            </div>
            <span className={clsx('badge', band.chip)}>{band.label}</span>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Areas whose last two months are below the two before them.
 *
 * Averages hide this completely: a KRA at 95, 92, 78, 70 averages 84 and
 * is called fine. The direction is the finding, so it is reported on its
 * own terms rather than waiting for the average to sink far enough to
 * trip the weak-area threshold.
 */
export function fallingAreas(rows: KraAttainmentRow[]) {
  const byKra = new Map<string, Array<{ month: string; pct: number }>>()
  for (const r of rows) {
    if (r.attainment_pct === null) continue
    if (r.status !== 'scored' && r.status !== 'finalized') continue
    const list = byKra.get(r.kra) ?? []
    list.push({ month: r.period_month, pct: r.attainment_pct })
    byKra.set(r.kra, list)
  }

  const out: Array<{ kra: string; delta: number; latest: number; months: number }> = []
  for (const [kra, list] of byKra) {
    const ordered = [...list].sort((a, b) => a.month.localeCompare(b.month))
    const trend = trendOf(ordered.map(r => r.pct))
    if (trend?.direction !== 'down') continue
    out.push({
      kra,
      delta: trend.delta,
      latest: ordered[ordered.length - 1].pct,
      months: ordered.length,
    })
  }
  return out.sort((a, b) => a.delta - b.delta)
}

/**
 * You against everybody with the same KPI, on one area.
 *
 * Deliberately an average and a headcount and nothing else. The point is
 * to say "there is room here", not to let somebody work out what a named
 * colleague scored — which is why the server refuses to answer at all
 * for a group of fewer than three.
 */
function BehindRow({
  kra, my_avg, peer_avg, peers,
}: KraBenchmarkRow) {
  const gap = (peer_avg ?? 0) - (my_avg ?? 0)
  return (
    <div className="flex items-center gap-3 rounded-lg border border-ink-200 p-3">
      <Users className="h-4 w-4 shrink-0 text-ink-400" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink-900">{kra}</p>
        <p className="text-xs text-ink-500">
          The {peers} others doing this job average {peer_avg!.toFixed(0)}%
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold tabular-nums text-ink-800">
          {my_avg!.toFixed(0)}%
        </p>
        <p className="text-[11px] text-ink-400">{gap.toFixed(0)} behind</p>
      </div>
    </div>
  )
}

function SlippingRow({
  kra, delta, latest, months,
}: {
  kra: string; delta: number; latest: number; months: number
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
      <TrendingDown className="h-4 w-4 shrink-0 text-amber-700" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink-900">{kra}</p>
        <p className="text-xs text-amber-800">
          Down {Math.abs(delta).toFixed(0)} points over the last two months
        </p>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold tabular-nums text-ink-800">
          {latest.toFixed(0)}%
        </p>
        <p className="text-[11px] text-ink-400">latest of {months}</p>
      </div>
    </div>
  )
}

/**
 * Attainment per KRA.
 *
 * Grouped by section rather than sorted purely by percentage: core values
 * are not a job-role KRA and are the same row for everyone, so mixing
 * them into the job-role ranking invites a false comparison. Job role
 * first, weakest at the top; core values always last, on its own.
 */
export function KraBars({ rows }: { rows: KraAttainmentRow[] }) {
  const byKra = new Map<
    string,
    { section: string; total: number; marks: number; weightage: number; n: number }
  >()
  for (const r of rows) {
    if (r.attainment_pct === null) continue
    const cur = byKra.get(r.kra)
      ?? { section: r.section, total: 0, marks: 0, weightage: Number(r.weightage), n: 0 }
    cur.total += r.attainment_pct
    cur.marks += Number(r.score ?? 0)
    // A KPI corrected mid-year changes the weightage; the later one is
    // the one in force.
    cur.weightage = Number(r.weightage)
    cur.n += 1
    byKra.set(r.kra, cur)
  }

  const all = [...byKra.entries()].map(([kra, v]) => ({
    kra,
    section: v.section,
    pct: v.total / v.n,
    marks: v.marks / v.n,
    weightage: v.weightage,
  }))
  const jobRole = all.filter(i => i.section === 'job_role').sort((a, b) => a.pct - b.pct)
  // The standard bands, in the order they appear on the KPI. Kept out of
  // the job-role ranking and out of each other's: a weak ESMS month and a
  // weak KRA are different problems with different owners.
  const standard = (['esms', 'core_values'] as const)
    .map(key => ({ key, rows: all.filter(i => i.section === key) }))
    .filter(g => g.rows.length > 0)

  if (all.length === 0) {
    return <p className="text-sm text-ink-500">No scored months yet.</p>
  }

  return (
    <div className="space-y-4">
      {jobRole.length > 0 && (
        <div className="space-y-3">
          <p className="text-[11px] font-semibold uppercase tracking-label text-ink-400">
            Job Role — 80%
          </p>
          {jobRole.map(i => <Bar key={i.kra} kra={i.kra} pct={i.pct} marks={i.marks} weightage={i.weightage} />)}
        </div>
      )}

      {standard.map(({ key, rows: group }) => (
        <div key={key} className="space-y-3 border-t border-ink-100 pt-4">
          <p className="text-[11px] font-semibold uppercase tracking-label text-ink-400">
            {SECTION_SHORT[key]}
          </p>
          {group.map(i => <Bar key={i.kra} kra={i.kra} pct={i.pct} marks={i.marks} weightage={i.weightage} />)}
        </div>
      ))}

      <p className="pt-1 text-[11px] text-ink-400">
        The marker sits at {WEAK_THRESHOLD}% — anything left of it is below Good.
      </p>
    </div>
  )
}

function Bar({
  kra, pct, marks, weightage,
}: {
  kra: string
  pct: number
  marks: number
  weightage: number
}) {
  const band = bandFor(pct) as Band
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <span className="truncate text-sm text-ink-700">{kra}</span>
        {/*
          The marks first, then the share they are of.

          It was the percentage alone, under a heading that reads
          "Job Role — 80%" — so a row saying 96% invited exactly one
          reading, that somebody had scored 96 of the 80, which is not a
          thing. It is 96% of that KRA's own weightage: 38.3 of its 40.
          Both numbers are useful and only the pair is unambiguous, so
          the marks lead and the percentage sits beside them as the
          colour-carrying summary.
        */}
        <span className="flex shrink-0 items-baseline gap-1.5">
          <span className="text-xs tabular-nums text-ink-500">
            {marks.toFixed(1)}
            <span className="text-ink-400"> of {weightage}</span>
          </span>
          <span className={clsx('text-xs font-semibold tabular-nums', band.accent)}>
            {pct.toFixed(0)}%
          </span>
        </span>
      </div>
      <div className="relative h-2 overflow-hidden rounded-full bg-ink-100">
        {/* scaleX, not width: a transform is composited on its own, where
            width forces layout and paint. Same reason as the score meter. */}
        <div
          className={clsx('absolute inset-y-0 left-0 w-full origin-left rounded-full', band.bar)}
          style={{
            transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})`,
            transition: 'transform var(--dur-ui) var(--ease-out)',
          }}
        />
        {/* The line below which we call something weak. */}
        <div
          className="absolute inset-y-0 w-px bg-ink-400/50"
          style={{ left: `${WEAK_THRESHOLD}%` }}
          title={`Below ${WEAK_THRESHOLD}% needs attention`}
        />
      </div>
    </div>
  )
}
