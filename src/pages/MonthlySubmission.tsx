import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import clsx from 'clsx'
import {
  ArrowLeft, Send, Save, Lock, Trash2, Undo2, MessageSquare, MessageSquarePlus, Paperclip, CheckCircle2,
  Shuffle, ArrowUp, ArrowDown,
  Bot,
} from 'lucide-react'
import { ScoreCutNotice } from '@/components/ScoreCutReason'
import { SelfParts, PartsTable, partsAverage, type PartDraft } from '@/components/CoreParts'
import RuleTraits from '@/components/RuleTraits'
import OutOfInput from '@/components/OutOfInput'
import KpiStatusNote from '@/components/KpiStatusNote'
import { useAuth } from '@/contexts/AuthContext'
import { supabase, friendlyError } from '@/lib/supabase'
import { useQuery } from '@tanstack/react-query'
import Dialog from '@/components/Dialog'
import {
  useKaFill, kaValue, useSubmission, useOpenSubmission, useSaveItemValues, useSaveCoreRatings, useSaveCoreParts,
  useSubmissionAction, useCoreValues, useMyAssignment, useSaveMonthlyTarget,
  useOpenRequestFor, useRequestAction, useScoreQueryState, useRaiseScoreQuery,
  useScoreQueries, useUseAlternate, useTatPolicy, forPeople, currentFy, type QueryPointInput,
} from '@/lib/queries'
import { isPastLastDay, lastDayLabel } from '@/lib/lastDay'
import { TimeLeft } from '@/components/TimeLeft'
import { ReopenRequest } from '@/components/ReopenRequest'
import { monthLabel, isMonthOpen } from '@/lib/fy'
import {
  calcKpiScore, weightedCoreValueRatings, RATING_SCALE, ratingToPoints, corePoints, ruleDirection, type ScoringRule, type RuleParams,
} from '@/lib/scoring'
import {
  Alert, PageLoader, Spinner, ScorePill, StatusBadge, StatTile, EmptyState,
} from '@/components/ui'
import { bandOfRating, bandFor } from '@/lib/bands'
import MonthFiles from '@/components/MonthFiles'
import type { KpiSubmissionItem, ScoreQueryState, Alternate, CorePartRating } from '@/types/db'

export default function MonthlySubmission() {
  const { month = '' } = useParams()
  const navigate = useNavigate()
  const { employee } = useAuth()
  const fy = currentFy()

  const { data, isLoading, refetch } = useSubmission(employee?.id, month)
  const { data: assignmentData } = useMyAssignment(employee?.id, fy)
  const { data: coreValues } = useCoreValues()
  const openSub = useOpenSubmission()
  const saveItems = useSaveItemValues()
  /*
    Rating their own core values, on a KPI that asks for it (0214; the user, 16 Oct): a rating and
    a required comment on each, saved with the month. The manager's rating is what counts.
  */
  const saveCore = useSaveCoreRatings()
  const coreSelf = !!assignmentData?.assignment?.core_self_rating
  const coreWeights = coreSelf ? assignmentData?.assignment?.core_value_weights ?? null : null
  const [selfCore, setSelfCore] = useState<Record<string, { rating: string; remarks: string }>>({})
  const selfOf = (r: { id: string; self_rating: string | null; self_remarks?: string | null }) =>
    selfCore[r.id] ?? { rating: r.self_rating ?? '', remarks: r.self_remarks ?? '' }
  /*
    Core values in parts (0225; Ajith sir, through the user, 28 Oct): each part rated, the learning goals written
    each month, one comment per core value. The core value's score is its parts' average.
  */
  const saveParts = useSaveCoreParts()
  const [selfParts, setSelfParts] = useState<Record<string, PartDraft>>({})
  const partDraft = (p: { id: string; self_rating: string | null; goal: string | null }) =>
    selfParts[p.id] ?? { rating: p.self_rating ?? '', goal: p.goal ?? '' }
  const saveTarget = useSaveMonthlyTarget()
  const action = useSubmissionAction()
  const requestAction = useRequestAction()

  const [achieved, setAchieved] = useState<Record<string, string>>({})
  const [targets, setTargets] = useState<Record<string, string>>({})
  // A note against each row, in the person's own words: why the figure is what it is.
  const [notes, setNotes] = useState<Record<string, string>>({})
  // Which rows have their note box open; the Add a note button sits in the score row (the user, 12 Nov).
  const [notesOpen, setNotesOpen] = useState<Record<string, boolean>>({})
  const [remarks, setRemarks] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const [deleteReason, setDeleteReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Recall (0245): back to a draft while the manager has not started on it (the user, 2 Nov).
  const [recallOpen, setRecallOpen] = useState(false)
  const [recalling, setRecalling] = useState(false)
  const [recallError, setRecallError] = useState('')

  const submission = data?.submission ?? null
  const items = data?.items ?? []
  const { data: tatPolicy } = useTatPolicy()
  // No last days for anyone in the list (0293): this month's team member, or its manager on the scoring side.
  const policy = forPeople(tatPolicy, submission?.employee_id, submission?.manager_id)
  // The last day to submit (0153): after it nothing more is entered.
  // A month opened on an approved request (0273) has its own later last day.
  const pastLastDay = isPastLastDay(month, 'tm', policy, undefined, submission?.reopen_tm_until)
  const lastDay = lastDayLabel(month, 'tm', policy, submission?.reopen_tm_until)
  const editable = (submission?.status === 'draft' || submission?.status === 'returned') && !pastLastDay
  // Asked of the database: it knows whether the manager has saved anything on the month.
  const { data: canRecall = false, refetch: recheckRecall } = useQuery({
    queryKey: ['kpi_can_recall', submission?.id, submission?.status],
    enabled: submission?.status === 'submitted',
    queryFn: async () => !!(await supabase.rpc('kpi_can_recall', { p_submission_id: submission!.id })).data,
  })
  const recall = async () => {
    if (!submission) return
    setRecalling(true)
    setRecallError('')
    const { error } = await supabase.rpc('kpi_recall', { p_submission_id: submission.id })
    setRecalling(false)
    if (error) { setRecallError(friendlyError(error)); void recheckRecall(); return }
    setRecallOpen(false)
    await refetch()
    setNotice(`${monthLabel(month)} is back with you as a draft. Submit it again when it is ready.`)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const { data: openDeletion } = useOpenRequestFor('deletion', submission?.id)
  const { data: queryState } = useScoreQueryState(submission?.id)

  // Seed local state once the server data lands.
  useEffect(() => {
    if (!data?.submission) return
    setAchieved(Object.fromEntries(
      data.items.map(i => [i.id, i.self_achieved?.toString() ?? '']),
    ))
    setTargets(Object.fromEntries(
      data.items.map(i => [i.id, i.target_value?.toString() ?? '']),
    ))
    setNotes(Object.fromEntries(data.items.map(i => [i.id, i.self_remarks ?? ''])))
    setRemarks(data.submission.employee_remarks ?? '')
  }, [data])

  // KL automatic KPIs (0349, test logins only): the figure fills the box, which is then locked.
  const ka = useKaFill(submission?.id).data
  const kaRefetched = useRef(false)
  useEffect(() => {
    if (!ka || !data?.items) return
    const auto = Object.fromEntries(data.items.flatMap(i => { const v = kaValue(ka, i.id); return v === undefined ? [] : [[i.id, v]] }))
    if (!Object.keys(auto).length) return
    setAchieved(prev => ({ ...prev, ...auto }))
    if (!kaRefetched.current) { kaRefetched.current = true; refetch() }
  }, [ka, data])

  /*
    The manager's core-value ratings, rolled into the 0–100 figure that
    scores the block.

    It used to be the employee's own ratings, live as they typed. They no
    longer rate them, so the only figure that exists is the manager's —
    null until the month is scored, which is correct: an unrated block
    should read as blank rather than as nought out of twenty.
  */
  const isScored = submission?.status === 'scored' || submission?.status === 'finalized'

  const coreRolled = useMemo(
    () => weightedCoreValueRatings((data?.ratings ?? []).map(r => ({ core_value_id: r.core_value_id, label: r.manager_rating, points: r.manager_points })), coreWeights),
    [data, coreWeights],
  )
  const partsOf = useMemo(() => {
    const m = new Map<string, CorePartRating[]>()
    for (const p of data?.parts ?? []) m.set(p.rating_id, [...(m.get(p.rating_id) ?? []), p])
    return m
  }, [data])
  // The team member's own points on a core value: its parts' average as typed, or its one rating.
  const selfPointsOf = (r: { id: string; self_rating: string | null; self_remarks?: string | null }) => {
    const parts = partsOf.get(r.id)
    return parts?.length ? partsAverage(parts.map(p => partDraft(p).rating)) : ratingToPoints(selfOf(r).rating)
  }

  const liveScore = (item: KpiSubmissionItem) => {
    const raw = item.section === 'core_values'
      ? coreRolled
      : achieved[item.id] === '' || achieved[item.id] === undefined
      ? null
      : Number(achieved[item.id])
    // Score against the target as currently typed, so editing it updates
    // the number immediately rather than only after a save.
    const t = targets[item.id]
    const target = t === '' || t === undefined ? item.target_value : Number(t)
    return calcKpiScore(
      item.scoring_rule as ScoringRule,
      item.weightage,
      target,
      raw,
      item.rule_params as RuleParams,
    )
  }

  // core_value_ratings has no sort column of its own, so order by the
  // definition's — otherwise the five values appear in whatever order
  // Postgres returns them, which changes between loads.
  const sortedRatings = useMemo(() => {
    const order = new Map((coreValues ?? []).map(c => [c.id, c.sort_order]))
    return [...(data?.ratings ?? [])].sort(
      (a, b) => (order.get(a.core_value_id) ?? 0) - (order.get(b.core_value_id) ?? 0),
    )
  }, [data, coreValues])

  const jobRows = items.filter(i => i.section === 'job_role')
  const esmsRows = items.filter(i => i.section === 'esms')
  const coreRows = items.filter(i => i.section === 'core_values')
  const jobTotal = jobRows.reduce((a, i) => a + liveScore(i), 0)
  const esmsTotal = esmsRows.reduce((a, i) => a + liveScore(i), 0)
  const coreTotal = coreRows.reduce((a, i) => a + liveScore(i), 0)
  const hasEsms = esmsRows.length > 0
  const notScored = submission?.deadline_outcome === 'not_scored'

  /*
    Whether the final figure is anything other than the manager's.

    0095 moved score_blend to 0/1 — the appraisal is the manager's
    judgement, and the employee's own figure is kept for comparison
    rather than for counting. So these two are the same number, and have
    been for every month scored since.

    Asked of the data rather than assumed, because the blend is a row in
    app_settings and not a constant. If it is ever put back, both tiles
    return on their own and neither caption has to be remembered.

    Same rule and same tolerance as the Month-by-month table, so the two
    screens cannot disagree about whether a month was adjusted.
  */
  const adjusted =
    submission?.final_total_score != null
    && submission.mgr_total_score != null
    && Math.abs(submission.final_total_score - submission.mgr_total_score) > 0.005
  // 20 normally, 15 for the people who also carry ESMS. Every core-value
  // figure on this page is out of it, and it was being recomputed inline
  // in five places — including none of the ones that needed it to colour
  // the score correctly.
  const coreWeight = coreRows.reduce((a, i) => a + Number(i.weightage), 0)
  // The same question of the core values alone: does their final differ from the manager's figure?
  const coreAdjusted =
    coreRows[0]?.final_score != null
    && coreRows[0]?.manager_score != null
    && Math.abs(coreRows[0].final_score - coreRows[0].manager_score) > 0.005
  // The same treatment for the other two bands, which were summed from
  // the rows in one place and hard-coded to 80 in another.
  //
  // Summed rather than assumed, because these numbers decide the colour
  // of a block's score as well as its caption, and a colour derived from
  // a constant that disagreed with the rows would be wrong in exactly
  // the case worth catching.
  const jobWeight = jobRows.reduce((a, i) => a + Number(i.weightage), 0)
  const esmsWeight = esmsRows.reduce((a, i) => a + Number(i.weightage), 0)

  /*
    What this person actually assessed, and what it is out of.

    Job role and ESMS are the blocks they fill in by hand. Core values
    are not: they stopped rating those, so the core figure on this page
    is the manager's, and adding it to the two that are theirs produced a
    "My total" that was part theirs and part somebody else's — out of
    100, when 100 was never reachable on their own.

    This is the figure the manager's own screen already shows them
    against, and it is the one a score query is really about.
  */
  /*
    On a KPI where the team member rates their own core values (0214), those are theirs too, so the
    core values earned from their own ratings join their assessment, out of 100 (the user, 17 Oct).
    Each value earns its rating's share of its own weight: Very Good on a 10% value is 8.
  */
  const earnedOf = (coreValueId: string, pts: number | null) => {
    const w = coreWeights?.[coreValueId] ?? coreWeight / Math.max(1, sortedRatings.length)
    return pts === null ? null : (pts * Number(w)) / 100
  }
  const selfCoreEarned = sortedRatings.map(r => earnedOf(r.core_value_id, isScored ? corePoints(r.self_points, r.self_rating) : selfPointsOf(r)))
  const selfCoreTotal = coreSelf && selfCoreEarned.some(e => e !== null)
    ? Math.round(selfCoreEarned.reduce<number>((t, e) => t + (e ?? 0), 0) * 100) / 100
    : null
  const selfTotal = jobTotal + esmsTotal + (coreSelf ? selfCoreTotal ?? 0 : 0)
  const selfWeight = jobWeight + esmsWeight + (coreSelf ? coreWeight : 0)

  // What each row could measure instead, keyed by the KPI row it came
  // from. Read off the assignment rather than the month, because the
  // choice is between things agreed for the year.
  const altsByItem = useMemo(
    () => new Map((assignmentData?.items ?? []).map(i => [i.id, i.alternates ?? []])),
    [assignmentData],
  )

  /**
   * The blocks that are filled in by hand, in reading order.
   *
   * ESMS is scored exactly like a job role row — a number against a
   * target — so it is the same editor, with the target locked because
   * it is fixed at 100 for everyone who carries it.
   */
  const measuredBlocks = [
    {
      key: 'job_role', label: 'Job Role', rows: jobRows,
      total: jobTotal, weight: jobWeight,
      targetFixed: false,
    },
    ...(hasEsms ? [{
      key: 'esms', label: 'ESMS', rows: esmsRows,
      total: esmsTotal, weight: esmsWeight,
      targetFixed: true,
    }] : []),
  ]

  const save = async () => {
    setError(null)
    try {
      // Targets first: the achieved value is scored against them, and the
      // database recomputes on each write.
      for (const i of items.filter(i => i.section !== 'core_values')) {
        const t = targets[i.id]
        const next = t === '' || t === undefined ? null : Number(t)
        if (next !== i.target_value) {
          await saveTarget.mutateAsync({ itemId: i.id, target: next })
        }
      }

      await saveItems.mutateAsync({
        role: 'self',
        updates: items
          .filter(i => i.section !== 'core_values')
          .map(i => ({
            id: i.id,
            achieved: achieved[i.id] === '' || achieved[i.id] === undefined
              ? null : Number(achieved[i.id]),
            // An empty note is no note.
            remarks: (notes[i.id] ?? '').trim() || null,
          })),
      })
      if (coreSelf && editable) {
        await saveCore.mutateAsync({
          role: 'self',
          updates: (data?.ratings ?? []).map(r => {
            const v = selfOf(r)
            return { id: r.id, rating: v.rating || null, remarks: v.remarks.trim() || null }
          }),
        })
        if (data?.parts.length) {
          await saveParts.mutateAsync({
            role: 'self',
            updates: data.parts.map(p => {
              const v = partDraft(p)
              return { id: p.id, rating: v.rating || null, goal: p.is_goal ? v.goal.trim() || null : undefined }
            }),
          })
        }
      }
      /*
        Otherwise core values are not self-rated, so nothing is written for
        them here. The rows still exist and the manager still fills them;
        what has gone is the employee's copy of the judgement, which
        stopped counting when the manager's figure became the score.
      */
      if (submission && remarks !== (submission.employee_remarks ?? '')) {
        await supabase.from('kpi_submissions')
          .update({ employee_remarks: remarks }).eq('id', submission.id)
      }
      await refetch()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.')
      return false
    }
  }

  const onSaveDraft = async () => {
    if (await save()) setNotice('Saved. You can come back and finish later.')
  }

  const onSubmit = async () => {
    if (!submission) return
    setNotice(null)
    if (!(await save())) return
    try {
      await action.mutateAsync({ action: 'submit_self', submissionId: submission.id })
      // Back to the list rather than sitting on a month that is now
      // read-only and has nothing left to do on it. The confirmation
      // travels with the navigation so it lands where the eye does —
      // next to the row that has just changed to Submitted.
      navigate('/history', {
        replace: true,
        state: { notice: `${monthLabel(month)} has been submitted to your manager.` },
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit.')
    }
  }

  const onRequestDeletion = async () => {
    if (!submission || !deleteReason.trim()) return
    setError(null)
    setNotice(null)
    try {
      await requestAction.mutateAsync({
        kind: 'deletion',
        action: 'request',
        subjectId: submission.id,
        reason: deleteReason,
      })
      setShowDelete(false)
      setDeleteReason('')
      setNotice('Sent to your manager. HR approves the removal after them.')
    } catch (err) {
      // Clearing the notice matters as much as setting the error: the
      // previous "sent to your manager" was still on screen underneath a
      // failure, which read as both things having happened.
      setNotice(null)
      setError(err instanceof Error ? err.message : 'Could not send that request.')
    }
  }

  if (isLoading) return <PageLoader />

  // ---- month has not finished yet ----
  if (!isMonthOpen(month)) {
    return (
      <div className="space-y-4">
        <BackLink />
        <Alert kind="info" title={`${monthLabel(month)} is not open yet`}>
          A month can only be assessed once it has finished. {monthLabel(month)} will
          open at the start of the following month.
        </Alert>
      </div>
    )
  }

  // ---- nothing opened yet ----
  if (!submission) {
    const kpiActive = assignmentData?.assignment?.status === 'active'
    return (
      <div className="space-y-4">
        <BackLink />
        {pastLastDay && (
          <Alert kind="error" title={`The last day to submit ${monthLabel(month)} was ${lastDay}`}>
            It was not submitted, so the month is scored 0.
          </Alert>
        )}
        {!kpiActive ? (
          // Whose move it is, by name: a draft handed back after a revision is the person's own, not the manager's.
          // Said after the last day too: a month missed while the KPI was being changed gets its Request to open
          // once the KPI is approved again, as the month is then opened and closed at 0 (the user, 28 Nov).
          <KpiStatusNote assignment={assignmentData?.assignment ?? null} fy={fy} where="month" />
        ) : pastLastDay ? null : (
          <EmptyState title={`${monthLabel(month)} has not been started`}>
            <p>Open the month to enter what you achieved.</p>
            <button
              className="btn-primary mt-4"
              disabled={openSub.isPending}
              onClick={() =>
                employee && openSub.mutateAsync({ month })
                  .catch(e => setError(e.message))
              }
            >
              {openSub.isPending && <Spinner className="h-4 w-4" />}
              Start {monthLabel(month)}
            </button>
            {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}
          </EmptyState>
        )}
      </div>
    )
  }

  const busy = saveItems.isPending || action.isPending

  return (
    <div className="space-y-5">
      <div>
        <BackLink />
        <div className="mt-2 flex items-center gap-2 sm:gap-3">
          <h1 className="text-lg font-semibold text-ink-900 sm:text-xl">
            {monthLabel(month)} assessment
          </h1>
          <StatusBadge
            status={submission.status}
            queried={queryState?.existing_status === 'open'}
          />
          {/* Read-only said on the title row, not in a box of its own (the user, 12 Nov: "why this much area?"). */}
          {!editable && submission.status !== 'returned' && !submission.deadline_outcome && !pastLastDay && (
            <span className="ml-auto inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-ink-500">
              <Lock className="h-3.5 w-3.5" />
              Read-only
            </span>
          )}
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      {/* The last day (0153), said before it and after it. */}
      {(submission.deadline_outcome === 'not_submitted'
        || (pastLastDay && (submission.status === 'draft' || submission.status === 'returned'))) && (
        <Alert kind="error" title={`The last day to submit ${monthLabel(month)} was ${lastDay}`}>
          It was not submitted, so the month is scored 0.
          {/* The team member missed it, so the team member asks (0273). */}
          {submission.deadline_outcome === 'not_submitted' && (
            <ReopenRequest submissionId={submission.id} title={`Open ${monthLabel(month)}?`} sendLabel="Send to your manager" />
          )}
        </Alert>
      )}
      {submission.deadline_outcome === 'not_scored' && (
        <Alert kind="warning" title="Your manager did not score this month in time">
          Your own job role score counts, with full marks for core values.
        </Alert>
      )}
      {editable && lastDay && (
        <Alert kind="warning" title={<TimeLeft period={month} side="tm" policy={policy} reopen={submission.reopen_tm_until} />}>
          Last day {lastDay}. Not submitted by then, the month is scored 0.
        </Alert>
      )}

      {submission.status === 'returned' && !pastLastDay && (
        <Alert kind="warning" title="Your manager sent this back">
          <p className="italic">“{submission.return_reason}”</p>
        </Alert>
      )}


      {/* ---- scored: mine, then the manager's parts, then the final, in one row (the user, 12 Nov: "4 grid in same
          row but grid is not in same order, check for phone also"); two by two on a phone ---- */}
      {isScored ? (
        <div className={clsx('grid grid-cols-2 gap-3 sm:grid-cols-3', (hasEsms ? 1 : 0) + (adjusted ? 1 : 0) === 0 ? 'lg:grid-cols-4'
          : (hasEsms ? 1 : 0) + (adjusted ? 1 : 0) === 1 ? 'lg:grid-cols-5' : 'lg:grid-cols-6')}>
          <StatTile
            label="My assessment"
            value={selfTotal.toFixed(2)}
            // Split like the final when there is more than job role to split (the user, 12 Nov).
            sub={hasEsms || coreSelf
              ? [`Job ${jobTotal.toFixed(2)}`, hasEsms && `ESMS ${esmsTotal.toFixed(2)}`,
                 coreSelf && `Core ${(selfCoreTotal ?? 0).toFixed(2)}`].filter(Boolean).join(' · ')
              : `job role, out of ${selfWeight}`}
          />
          {/* On a phone only mine and the final (the user, 12 Nov: "only 2 grid enough"); the parts show from sm up. */}
          <div className="hidden sm:contents">
            {/* The manager never scored (0153): no manager figures, not 0.00 (the user, 13 Nov: E2134 "why 100?"). */}
            <StatTile label="Job role" value={notScored ? '—' : (submission.mgr_job_role_score ?? 0).toFixed(2)} sub={notScored ? 'not scored by manager' : `by manager, out of ${jobWeight}`} />
            {hasEsms && <StatTile label="ESMS" value={notScored ? '—' : (submission.mgr_esms_score ?? 0).toFixed(2)} sub={notScored ? 'not scored by manager' : `by manager, out of ${esmsWeight}`} />}
            <StatTile label="Core values" value={notScored ? '—' : coreTotal.toFixed(2)} sub={notScored ? 'not scored by manager' : `by manager, out of ${coreWeight}`} />
            {adjusted && (
              <StatTile label="Manager's total" value={<ScorePill value={submission.mgr_total_score} size="lg" />} sub="what your manager scored" />
            )}
          </div>
          <StatTile
            label="Final score"
            // The same size as My assessment beside it, its colour in the text, no box (the user, 12 Nov).
            value={submission.final_total_score == null ? '—' : (
              <span className={bandFor(Number(submission.final_total_score))?.accent}>
                {Number(submission.final_total_score).toFixed(2)}
              </span>
            )}
            // The final's own parts: for a month the manager never scored, the own job role and full core values.
            sub={[`Job ${Number(submission.final_job_role_score ?? submission.mgr_job_role_score ?? 0).toFixed(2)}`,
              hasEsms && `ESMS ${Number(submission.final_esms_score ?? submission.mgr_esms_score ?? 0).toFixed(2)}`,
              `Core ${Number(submission.final_core_score ?? coreTotal).toFixed(2)}`].filter(Boolean).join(' · ')}
            tone="brand"
          />
        </div>
      ) : (
      // Before scoring: on a phone only My assessment so far, its split under it (the user, 12 Nov: "space wasteage").
      <div className={clsx('grid gap-3', hasEsms ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
        <div className="hidden sm:contents">
          <StatTile label="Job role" value={jobTotal.toFixed(2)} sub={`out of ${jobWeight}`} />
          {hasEsms && <StatTile label="ESMS" value={esmsTotal.toFixed(2)} sub={`out of ${esmsWeight}`} />}
          <StatTile
            label="Core values"
            value={coreSelf && selfCoreTotal !== null
              ? selfCoreTotal.toFixed(2)
              : <span className="text-2xl font-semibold text-ink-300">—</span>}
            sub={coreSelf ? `your rating, out of ${coreWeight}` : 'Your manager rates these'}
          />
        </div>
        <StatTile
          label={editable ? 'My assessment so far' : 'My assessment'}
          value={selfTotal.toFixed(2)}
          sub={hasEsms || coreSelf
            ? [`Job ${jobTotal.toFixed(2)}`, hasEsms && `ESMS ${esmsTotal.toFixed(2)}`,
               coreSelf && `Core ${(selfCoreTotal ?? 0).toFixed(2)}`].filter(Boolean).join(' · ')
            : `job role, out of ${selfWeight}`}
          tone="brand"
        />
      </div>
      )}

      {/* Why the manager's figure is lower, next to the figure rather
          than at the bottom with the remarks. It is the answer to the
          question the number just raised, and somebody who has to scroll
          past six KRAs to find it has already decided to raise a query.

          Its own card, stacked, one column — the reason is prose and
          gets the full width to be prose in. */}
      {submission.score_cut_reason &&
       (submission.status === 'scored' || submission.status === 'finalized') && (
        <ScoreCutNotice
          reason={submission.score_cut_reason}
          canQuery={submission.status === 'scored'}
        />
      )}

      {/* ---- the rows entered by hand: job role, then ESMS ---- */}
      {measuredBlocks.map(block => (
      <div key={block.key} className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-200 bg-ink-50 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-ink-800">
            {block.label} <span className="font-normal text-ink-500">— {block.weight}%</span>
          </h3>
          <ScorePill value={block.total} outOf={block.weight} size="sm" />
        </div>
        {/* Each row its own box, not a hairline between them (the user, 12 Nov: people found 1 and 2 hard to tell apart). */}
        <div className="space-y-3 p-3 sm:p-4">
          {block.rows.map((item, idx) => (
            <div key={item.id} className="rounded-xl border border-ink-200 bg-ink-50/60 p-3">
              <div className="flex items-start justify-between gap-2">
                {/* Numbered like My KPI, a size smaller (the user, 12 Nov). */}
                <span
                  className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-[1.5px] border-violet-700 text-[11px] font-bold text-violet-700"
                  aria-hidden
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink-900">{item.kra}</p>
                </div>
                {(() => {
                  const dir = ruleDirection(item.scoring_rule as ScoringRule)
                  const Arrow = dir?.tone === 'lower' ? ArrowDown : ArrowUp
                  return (
                    <span className="badge gap-1 bg-ink-100 text-ink-600" title={dir?.label}>
                      {dir && <Arrow className={clsx('h-3 w-3', dir.tone === 'lower' ? 'text-violet-700' : 'text-sky-700')} aria-label={dir.label} />}
                      {item.weightage}%
                    </span>
                  )
                })()}
              </div>
              {/* The description under the title and the badge both, the full width of the box (the user, 12 Nov). */}
              {item.kpi_description && (
                <p className="mt-0.5 pl-7 text-sm text-ink-500">{item.kpi_description}</p>
              )}

              {/* This row can measure more than one thing, and which one
                  changes by month. Only shown where a choice actually
                  exists — a picker with one option in it is a control
                  that teaches people to ignore pickers. */}
              <AlternatePicker
                item={item}
                alternates={altsByItem.get(item.assignment_item_id ?? '') ?? []}
                editable={editable}
                onError={setError}
              />

              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                {/* Targets legitimately move month to month — a call quota
                    in April is not December's. Editable while the month is
                    open; the KRA, weightage and scoring rule are not.

                    ESMS is the exception: its target is 100 every month
                    for everyone, so the field shows it and will not take
                    an edit. */}
                <div>
                  <label className="label text-xs" htmlFor={`tgt-${item.id}`}>
                    Target {block.targetFixed && (
                      <span className="font-normal normal-case tracking-normal text-ink-400">
                        · fixed
                      </span>
                    )}
                  </label>
                  <input
                    id={`tgt-${item.id}`}
                    type="number" inputMode="decimal" step="any"
                    className="input"
                    disabled={!editable || block.targetFixed}
                    value={targets[item.id] ?? ''}
                    onChange={e => setTargets({ ...targets, [item.id]: e.target.value })}
                  />
                </div>

                {/*
                  Achieved, in the target's own terms, and saying so.

                  Against a target of 100 people were typing 8 — their score
                  out of 10 — because "My score … / 10" sat beside the box
                  (the user, 3 Oct: "some user think my score is target …
                  in achieved they are entering 8"). On 3 Oct, 282 rows by
                  129 people this year looked like it. The box now says what
                  it is out of, and a figure that looks like a score is
                  questioned below.
                */}
                <div>
                  <label className="label text-xs" htmlFor={`ach-${item.id}`}>
                    Achieved{kaValue(ka, item.id) !== undefined && <><span className="ml-1 text-ink-400">·</span> <Bot className="ka-bot inline h-3.5 w-3.5 align-[-2px]" aria-hidden /> <span className="ka-auto">AUTO</span></>}
                  </label>
                  <OutOfInput
                    id={`ach-${item.id}`}
                    target={targets[item.id] ?? ''}
                    disabled={!editable || kaValue(ka, item.id) !== undefined}
                    value={achieved[item.id] ?? ''}
                    onChange={v => setAchieved({ ...achieved, [item.id]: v })}
                  />
                </div>

                <div>
                  <label className="label text-xs">My score</label>
                  <div className="py-1.5">
                    {/* "/ 10" while filling it in; once sent, the % badge says it (the user, 12 Nov). */}
                    <ScorePill value={liveScore(item)} outOf={item.weightage} />
                    {editable && <span className="ml-1.5 text-xs text-ink-400">/ {item.weightage}</span>}
                  </div>
                </div>

                {/* Add a note at the right end of the My score row; the box opens full width below (the user, 12 Nov). */}
                {editable && !(notes[item.id] ?? '') && !notesOpen[item.id] && (
                  <div className="flex items-end justify-end sm:col-start-4">
                    <button
                      type="button"
                      onClick={() => setNotesOpen({ ...notesOpen, [item.id]: true })}
                      className="btn-press inline-flex items-center gap-1.5 rounded-lg py-2 text-sm font-medium text-violet-700 hover:text-violet-800"
                    >
                      <MessageSquarePlus className="h-4 w-4 shrink-0" />
                      Add a note
                    </button>
                  </div>
                )}

                {(submission.status === 'scored' || submission.status === 'finalized') && (
                  <div>
                    <label className="label text-xs">Manager</label>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
                      <ScorePill value={item.manager_score} outOf={item.weightage} />
                      {/*
                        Said, not left to be spotted. A manager's score that
                        differs from yours sat in its own pill with nothing
                        beside it, and 8.00 against 4.00 two columns apart is
                        easy to read past — the change is the thing the
                        person most needs to know about the month, and the
                        figure the manager used is why.
                      */}
                      <span className="hidden sm:inline"><ScoreChange item={item} mine={liveScore(item)} /></span>
                    </div>
                  </div>
                )}
                {/* On a phone the change gets the full row under both halves (the user, 12 Nov: "extend this full row"). */}
                {(submission.status === 'scored' || submission.status === 'finalized') && (
                  <div className="col-span-2 -mt-1 empty:hidden sm:hidden"><ScoreChange item={item} mine={liveScore(item)} /></div>
                )}
              </div>

              {editable && (
                <ScoreForResult
                  achieved={achieved[item.id] ?? ''}
                  target={targets[item.id] ?? ''}
                  weightage={item.weightage}
                />
              )}

              <RuleHint
                rule={item.scoring_rule as ScoringRule}
                weightage={item.weightage}
                params={item.rule_params as RuleParams}
              />

              <RowNote
                id={item.id}
                value={notes[item.id] ?? ''}
                editable={editable}
                open={!!notesOpen[item.id]}
                setOpen={o => setNotesOpen({ ...notesOpen, [item.id]: o })}
                onChange={v => setNotes({ ...notes, [item.id]: v })}
              />
            </div>
          ))}
        </div>
      </div>
      ))}

      {/* ---- core values ---- */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-ink-200 bg-ink-50 px-4 py-2.5">
          {/* 20% on the title's line, "Rated by your manager" under it (the user, 12 Nov). */}
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink-800">
              Alignment To Core Values <span className="whitespace-nowrap font-normal text-ink-500">— {coreWeight}%</span>
            </h3>
            {!isScored && !coreWeights && <p className="text-xs text-ink-500">Rated by your manager</p>}
          </div>
          {/* The manager's figure alone. "Mine" came off with the
              dropdown that produced it. */}
          <div className="flex items-center gap-3 text-xs text-ink-500">
            {isScored ? (
              <>
                {/* Their own total beside the manager's, when they rate core values too (the user, 17 Oct). */}
                {coreSelf && (
                  <>
                    <span>Mine</span>
                    <ScorePill value={selfCoreTotal} outOf={coreWeight} size="sm" />
                  </>
                )}
                {/* "Manager 72/100" came off: the same score again, out of 100 (the user, 12 Nov: "what is that 72/100?"). */}
                <ScorePill value={coreRows[0]?.manager_score} outOf={coreWeight} size="sm" />
              </>
            ) : coreWeights ? (() => {
              // The section's total from the team member's own ratings, as Job Role shows its own (the user, 17 Oct).
              const earned = sortedRatings.map(r => {
                const pts = selfPointsOf(r)
                return pts === null ? null : (pts * Number(coreWeights[r.core_value_id] ?? 0)) / 100
              })
              const total = earned.some(e => e !== null) ? Math.round(earned.reduce<number>((t, e) => t + (e ?? 0), 0) * 100) / 100 : null
              return <ScorePill value={total} outOf={coreWeight} size="sm" />
            })() : null}
          </div>
        </div>

        {/* Header row so the two assessments read as columns once scored. */}
        {/* One column, not two. There is no "my rating" any more. */}
        {isScored && !coreWeights && (
          <div className="hidden border-b border-ink-100 bg-ink-50/60 px-4 py-1.5 text-xs font-medium uppercase tracking-wide text-ink-400 sm:flex sm:gap-4">
            <span className="flex-1">Core value</span>
            <span className="w-40 text-center">Manager's rating</span>
          </div>
        )}

        <div className="divide-y divide-ink-100">
          {sortedRatings.map(rating => {
            const def = coreValues?.find(c => c.id === rating.core_value_id)
            const parts = partsOf.get(rating.id) ?? []
            /*
              Changed from WHAT, though.

              Nobody rates their own core values any more — 0095 made the
              manager's figure the score and the dropdown came off — so
              self_rating is null on 3,505 of the 3,970 rated rows in the
              year, and every one of them was being marked "changed"
              against a rating that was never given. Genuinely changed,
              across the whole company and all five months: 53.
            */
            const differs =
              isScored && !parts.length &&
              rating.manager_rating !== null &&
              rating.self_rating !== null &&
              rating.manager_rating !== rating.self_rating

            return (
              // Only the manager's chip to show: on a phone it sits on the core value's row (the user, 12 Nov).
              // and as low as the Core values score row under them.
              <div key={rating.id} className={clsx('sm:flex sm:items-center sm:gap-4 sm:p-4',
                (isScored && !coreWeights && !parts.length) || (!isScored && !coreSelf) ? 'flex items-center gap-3 px-4 py-2.5' : 'p-4')}>
                <div className="min-w-0 flex-1">
                  <p className={clsx('font-medium text-ink-900', ((isScored && !coreWeights && !parts.length) || (!isScored && !coreSelf)) && 'text-sm sm:text-base')}>
                    {def?.name ?? 'Core value'}
                    {/* This core value's own weight, when the KPI splits them (the user, 17 Oct). */}
                    {coreWeights?.[rating.core_value_id] != null && (
                      <span className="badge ml-2 bg-ink-100 align-middle text-ink-900">{Number(coreWeights[rating.core_value_id])}%</span>
                    )}
                  </p>
                  {/* No description on a phone (the user, 12 Nov). */}
                  {def?.description && (
                    <p className="mt-0.5 hidden text-sm text-ink-500 sm:block">{def.description}</p>
                  )}
                  {/*
                    What the rating earns of the value's weight, as job role rows show it: Very Good on a
                    10% value is 8 / 10. The manager's rating once scored, the team member's own before
                    (the user, 17 Oct).
                  */}
                  {coreWeights?.[rating.core_value_id] != null && (() => {
                    const w = Number(coreWeights[rating.core_value_id])
                    const earned = (pts: number | null) => (pts === null ? null : Math.round(pts * w) / 100)
                    const minePts = isScored ? corePoints(rating.self_points, rating.self_rating) : selfPointsOf(rating)
                    const mgrPts = corePoints(rating.manager_points, rating.manager_rating)
                    // In parts, the parts table below says what each was rated.
                    const mine = parts.length ? null : rating.self_rating
                    // Once scored, My score and Manager side by side, as job role rows show them (the user, 17 Oct).
                    return (
                      <div className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
                        <div>
                          <span className="label text-xs">My score</span>
                          <ScorePill value={earned(minePts)} outOf={w} />
                          <span className="ml-1.5 text-xs text-ink-400">/ {w}</span>
                          {isScored && !parts.length && <p className="mt-1 text-xs text-ink-500">{mine ?? 'Not rated'}</p>}
                        </div>
                        {isScored && (
                          <div>
                            <span className="label text-xs">Manager</span>
                            <ScorePill value={earned(mgrPts)} outOf={w} />
                            <span className="ml-1.5 text-xs text-ink-400">/ {w}</span>
                            {/* Raised or reduced against their own, green or red, as job role rows say it (the user, 17 Oct). */}
                            {(() => {
                              const a = earned(corePoints(rating.self_points, rating.self_rating)), b = earned(mgrPts)
                              const diff = a !== null && b !== null ? Math.round((b - a) * 100) / 100 : 0
                              return (
                                <p className="mt-1 text-xs text-ink-500">
                                  {diff !== 0 && (
                                    <span className={clsx('mr-1.5 font-medium', diff < 0 ? 'text-cyrixRed-700' : 'text-emerald-700')}>
                                      {diff < 0 ? '▼ Reduced' : '▲ Raised'} by {Math.abs(diff).toFixed(2)} ·
                                    </span>
                                  )}
                                  {!parts.length && (rating.manager_rating ?? 'Not rated')}
                                </p>
                              )
                            })()}
                          </div>
                        )}
                      </div>
                    )
                  })()}
                  {/* Once scored, both sides of a self-rated value: the two ratings and the two comments. */}
                  {/* Each part as the team member typed it, rated and averaged as they go. */}
                  {!isScored && coreSelf && parts.length > 0 && (() => {
                    const v = selfOf(rating)
                    return (
                      <>
                        <SelfParts parts={parts} draft={partDraft} editable={editable} name={def?.name ?? 'this core value'}
                          onChange={(p, next) => setSelfParts(s => ({ ...s, [p.id]: next }))} />
                        <textarea rows={2} className={`input mt-2 text-sm ${editable && !v.remarks.trim() ? 'border-amber-400' : ''}`}
                          aria-label={`Your comment on ${def?.name ?? 'this core value'}`}
                          disabled={!editable} value={v.remarks}
                          onChange={e => setSelfCore(c => ({ ...c, [rating.id]: { ...v, remarks: e.target.value } }))}
                          placeholder={`Briefly, what you did for ${def?.name ?? 'this core value'}`} />
                      </>
                    )
                  })()}
                  {isScored && coreSelf && parts.length > 0 && <PartsTable parts={parts} self="You" />}
                  {isScored && coreSelf && (
                    <div className="mt-2 space-y-1.5 text-sm">
                      {!coreWeights && !parts.length && (
                        <p>
                          <span className="text-ink-500">You: </span>
                          <span className="font-medium text-ink-900">{rating.self_rating ?? 'Not rated'}</span>
                          <span className="text-ink-500"> · Manager: </span>
                          <span className="font-medium text-ink-900">{rating.manager_rating ?? 'Not rated'}</span>
                        </p>
                      )}
                      {rating.self_remarks && (
                        <p className="rounded-lg bg-ink-50 px-3 py-2 text-ink-700">
                          <span className="block text-xs text-ink-400">Your comment</span>
                          {rating.self_remarks}
                        </p>
                      )}
                      {rating.manager_remarks && (
                        <p className="rounded-lg bg-violet-50 px-3 py-2 text-ink-700">
                          <span className="block text-xs text-violet-700">Manager's comment</span>
                          {rating.manager_remarks}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/*
                  Read-only for the person being appraised.

                  Rating your own alignment to the company's values was
                  always the softest question on the form and, since 0095
                  made the manager's figure the score, it counts for
                  nothing either. Leaving the dropdown there asked people
                  to make a judgement about themselves that no longer
                  goes anywhere -- and a control that changes nothing is
                  worse than no control, because the first time somebody
                  notices is when they compare it to their score.

                  Shown rather than removed: the five values are part of
                  what the month is marked out of, and a block that
                  vanishes from the employee's copy makes the 80/20 stop
                  adding up on the one screen where it should be plainest.
                */}
                {!isScored && coreSelf && !parts.length && (() => {
                  const v = selfOf(rating)
                  const set = (patch: Partial<{ rating: string; remarks: string }>) =>
                    setSelfCore(s => ({ ...s, [rating.id]: { ...v, ...patch } }))
                  return (
                    <div className="mt-2 space-y-2 sm:mt-0 sm:w-72">
                      <select className="input" aria-label={`Your rating for ${def?.name ?? 'this core value'}`}
                        disabled={!editable} value={v.rating} onChange={e => set({ rating: e.target.value })}>
                        <option value="">Your rating…</option>
                        {RATING_SCALE.map(r => <option key={r.label} value={r.label}>{r.label}</option>)}
                      </select>
                      <textarea rows={2} className={`input text-sm ${editable && v.rating && !v.remarks.trim() ? 'border-amber-400' : ''}`}
                        aria-label={`Your comment on ${def?.name ?? 'this core value'}`}
                        disabled={!editable} value={v.remarks} onChange={e => set({ remarks: e.target.value })}
                        placeholder={`Briefly, what you did for ${def?.name ?? 'this core value'}`} />
                    </div>
                  )
                })()}
                {/* No "Your manager rates this" on every row: the header says it once (the user, 12 Nov: "space wasteage"). */}

                {/*
                  The manager's verdict, in the colour that verdict has
                  everywhere else on the site.

                  It used to be red whenever it differed from the self
                  rating, which meant a Very Good — four of five, a good
                  month — was shown to the person in the same red the app
                  uses for Poor. Difference is not badness, and the app
                  already has one language for how good a thing is: the
                  band. So the chip carries the band and the word carries
                  the difference, which is the pair of facts the row is
                  actually reporting.
                */}
                {isScored && !coreWeights && !parts.length && (
                  <div className="shrink-0 sm:w-40">
                    <div
                      className={clsx(
                        'rounded-lg px-2.5 py-0.5 text-xs font-medium sm:px-3 sm:py-2 sm:text-sm',
                        bandOfRating(rating.manager_rating)?.chip
                          ?? 'bg-ink-50 font-normal text-ink-500',
                      )}
                    >
                      {rating.manager_rating ?? 'Not rated'}
                      {differs && (
                        <span className="ml-1.5 text-xs font-normal opacity-75">
                          changed
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {isScored && (
          <div className="flex items-center justify-between gap-3 border-t border-ink-100 bg-ink-50/60 px-4 py-3">
            <span className="text-sm font-medium text-ink-700">
              Core values score
            </span>
            {/*
              One figure. "Mine" came off here as it did from the header:
              nobody rates their own core values since 0095, so it read 0.00,
              in red, on every month — 100 of 3,218 scored months have a self
              figure at all, and it counts for nothing. And while score_blend
              is 0/1 the final is the manager's figure, the same number twice
              (the user, 3 Oct: "Why still core values mine showing? and
              manager n final is same isnt?"). The two are shown apart only
              if they ever differ, as the month's totals are.
            */}
            {coreAdjusted ? (
              <div className="flex items-center gap-5 text-sm">
                <span className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">
                    Manager
                  </span>
                  <ScorePill value={coreRows[0]?.manager_score} outOf={coreWeight} size="sm" />
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">
                    Final
                  </span>
                  <ScorePill value={coreRows[0]?.final_score} outOf={coreWeight} size="sm" />
                </span>
              </div>
            ) : (
              <ScorePill value={coreRows[0]?.final_score ?? coreRows[0]?.manager_score} outOf={coreWeight} size="sm" />
            )}
          </div>
        )}
      </div>

      {/* ---- remarks ---- */}
      <div className="card p-4">
        <label className="label" htmlFor="remarks">Anything to add? (optional)</label>
        <textarea
          id="remarks"
          rows={3}
          className="input"
          disabled={!editable}
          value={remarks}
          onChange={e => setRemarks(e.target.value)}
          placeholder="Context your manager should know when scoring this month"
        />
        {submission.manager_remarks && (
          <div className="mt-4 rounded-lg bg-ink-50 p-3">
            <p className="text-xs font-medium text-ink-500">Manager's remarks</p>
            <p className="mt-1 text-sm text-ink-700">{submission.manager_remarks}</p>
          </div>
        )}
      </div>

      {/* The month's supporting files, for checking and the record (the user, 2 Nov). */}
      <MonthFiles submissionId={submission.id} editable={editable} />

      {editable && (
        <div className="sticky bottom-16 flex flex-wrap gap-2 lg:bottom-0">
          <button onClick={onSubmit} disabled={busy} className="btn-primary">
            {busy ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
            Submit to manager
          </button>
          <button onClick={onSaveDraft} disabled={busy} className="btn-secondary">
            <Save className="h-4 w-4" /> Save draft
          </button>
        </div>
      )}

      {/* Questioning the score, once the manager has given one. Sits
          above the deletion panel deliberately: "I do not understand row
          three" is the thing somebody actually wants, and until now the
          only button on this screen was the one that destroys the whole
          month. */}
      {isScored && (
        <ScoreQueryPanel
          submissionId={submission.id}
          items={items}
          coreValueNames={(coreValues ?? []).map(c => c.name)}
          state={queryState ?? null}
        />
      )}

      {/* Once submitted a team member can no longer edit, so a month sent
          in by mistake is withdrawn rather than corrected — with their
          manager and then HR approving. Available on finalised months too:
          that is precisely when a wrong record needs removing, and HR has
          the final say either way. */}
      {recallOpen && (
        <Dialog title={`Recall ${monthLabel(month)}?`} icon={<Undo2 className="h-5 w-5 text-amber-600" />} onClose={() => setRecallOpen(false)}>
          <p className="text-sm text-ink-600">It comes back to you as a draft and leaves your manager's list until you submit it again.</p>
          {recallError && <p className="mt-3 text-sm text-cyrixRed-600" role="alert">{recallError}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" className="btn-secondary justify-center" onClick={() => setRecallOpen(false)}>Cancel</button>
            <button type="button" className="btn-primary justify-center !bg-amber-500 hover:!bg-amber-600" disabled={recalling} onClick={() => void recall()}>
              {recalling ? <Spinner className="h-4 w-4" /> : <Undo2 className="h-4 w-4" />} Recall
            </button>
          </div>
        </Dialog>
      )}

      {!editable && (
        <div className="card p-4">
          {openDeletion ? (
            // One open request at a time, enforced by a partial unique
            // index. Showing where it has got to is more use than a button
            // that can only fail.
            <div className="flex flex-wrap items-center gap-3">
              <Trash2 className="h-5 w-5 shrink-0 text-ink-300" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink-900">
                  Removal already requested
                </p>
                <p className="mt-0.5 text-sm text-ink-500">
                  {openDeletion.status === 'pending_manager'
                    ? 'Waiting for your manager to review it. HR decides after them.'
                    : 'Your manager approved it. Waiting on HR to remove the record.'}
                </p>
              </div>
              <span className="badge bg-amber-100 text-amber-800">
                {openDeletion.status === 'pending_manager' ? 'With manager' : 'With HR'}
              </span>
            </div>
          ) : !showDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-ink-900">
                  Submitted this by mistake?
                </p>
                <p className="mt-0.5 text-sm text-ink-500">
                  {canRecall
                    ? 'Recall it to change it, until your manager starts scoring. Or ask for it to be removed.'
                    : 'Ask for it to be removed. Your manager reviews it first, then HR.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {/* Back to a draft, while the manager has not started on it (the user, 2 Nov):
                    amber beside the red of deletion. */}
                {canRecall && (
                  <button type="button" className="btn-secondary !text-amber-600" onClick={() => { setRecallError(''); setRecallOpen(true) }}>
                    <Undo2 className="h-4 w-4" /> Recall
                  </button>
                )}
                <button
                  onClick={() => setShowDelete(true)}
                  className="btn-secondary !text-cyrixRed-700"
                >
                  <Trash2 className="h-4 w-4" /> Request deletion
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="font-medium text-ink-900">
                  Request deletion of {monthLabel(month)}
                </p>
                <p className="mt-0.5 text-sm text-ink-500">
                  This goes to your manager, then to HR. Nothing is removed until
                  both approve.
                </p>
              </div>
              <textarea
                rows={2}
                className="input"
                value={deleteReason}
                onChange={e => setDeleteReason(e.target.value)}
                placeholder="e.g. Entered against the wrong month"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={onRequestDeletion}
                  disabled={!deleteReason.trim() || requestAction.isPending}
                  className="btn-danger"
                >
                  {requestAction.isPending && <Spinner className="h-4 w-4" />}
                  Send to my manager
                </button>
                <button onClick={() => setShowDelete(false)} className="btn-secondary">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Questioning the score.
 *
 * "Raise a query" rather than "Object": it has to cover both the person
 * who does not understand row three and the person who thinks it is
 * wrong, and a button that makes you declare a dispute before you can
 * ask a question means the question does not get asked. Which of the two
 * it is gets said per row, where it is useful, because those need
 * different replies.
 *
 * Everything about whether the panel is offered comes from the database
 * — see score_query_state(). The rule and the sentence explaining a
 * refusal would otherwise be written twice and drift.
 */
function ScoreQueryPanel({
  submissionId, items, coreValueNames, state,
}: {
  submissionId: string
  items: KpiSubmissionItem[]
  /** The five values, for the nested tick boxes on the core-values row. */
  coreValueNames: string[]
  state: ScoreQueryState | null
}) {
  const raise = useRaiseScoreQuery()
  const { data: mine } = useScoreQueries(!!state?.existing_id)
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<Record<string, QueryPointInput>>({})
  const [error, setError] = useState<string | null>(null)

  const existing = mine?.find(r => r.query.submission_id === submissionId)

  // ---- already raised ----
  if (state?.existing_id) {
    const answered = state.existing_status === 'answered'
    return (
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-ink-200 bg-ink-50 px-4 py-2.5">
          <MessageSquare className="h-4 w-4 text-ink-400" />
          <h3 className="text-sm font-semibold text-ink-800">Your query</h3>
          <span className={clsx(
            'badge ml-auto',
            answered ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800',
          )}>
            {answered ? 'Answered' : 'With your manager'}
          </span>
        </div>
        <div className="space-y-3 p-4">
          {existing?.query.employee_note && (
            <p className="text-sm italic text-ink-700">“{existing.query.employee_note}”</p>
          )}
          {existing?.points.map(p => {
            const item = items.find(i => i.id === p.item_id)
            return (
              <div key={p.id} className="rounded-lg border border-ink-200 p-3">
                <p className="text-sm font-medium text-ink-900">
                  {item?.kra ?? 'A row of this month'}
                </p>
                <p className="mt-0.5 text-xs text-ink-500">
                  {p.kind === 'disagreement' ? 'Score disputed' : 'Clarification asked'}
                  {(p.sub_items ?? []).length > 0 && ` · ${p.sub_items!.join(', ')}`}
                  {p.evidence_name && ` · ${p.evidence_name}`}
                  {p.evidence_name && !p.evidence_path && ' (removed — window closed)'}
                </p>
                {p.note && <p className="mt-1 text-sm text-ink-600">{p.note}</p>}
              </div>
            )
          })}
          {answered && existing?.query.manager_response && (
            <div className="rounded-lg bg-ink-50 p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-ink-500">
                <CheckCircle2 className="h-3.5 w-3.5" /> Your manager's reply
              </p>
              <p className="mt-1 text-sm text-ink-800">{existing.query.manager_response}</p>
              <p className="mt-1.5 text-xs text-ink-500">
                {existing.query.score_changed
                  ? 'The score was changed as a result.'
                  : 'The score was left as it was.'}
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ---- cannot raise one ----
  if (!state?.can_raise) {
    if (!state?.reason) return null
    return (
      <p className="px-1 text-xs text-ink-400">
        <MessageSquare className="mr-1.5 inline h-3.5 w-3.5" />
        {state.reason}.
      </p>
    )
  }

  const chosen = Object.values(picked)
  const daysLeft = state.days_left ?? 0

  const toggle = (item: KpiSubmissionItem) => {
    setPicked(prev => {
      const next = { ...prev }
      if (next[item.id]) delete next[item.id]
      else next[item.id] = { item_id: item.id, kind: 'clarification', note: '' }
      return next
    })
  }

  const patch = (id: string, p: Partial<QueryPointInput>) =>
    setPicked(prev => ({ ...prev, [id]: { ...prev[id], ...p } }))

  const submit = async () => {
    setError(null)
    try {
      await raise.mutateAsync({ submissionId, note, points: chosen })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send that.')
    }
  }

  return (
    <div className="card p-4">
      {!open ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-ink-900">
              Something here not right?
            </p>
            <p className="mt-0.5 text-sm text-ink-500">
              Ask your manager about any row they scored — for an explanation,
              or because you think the figure is wrong.{' '}
              <span className="whitespace-nowrap">
                {daysLeft < 1
                  ? 'Less than a day left'
                  : `${Math.floor(daysLeft)} day${Math.floor(daysLeft) === 1 ? '' : 's'} left`}
                {' '}of {state.window_days}.
              </span>
            </p>
          </div>
          <button onClick={() => setOpen(true)} className="btn-secondary">
            <MessageSquare className="h-4 w-4" /> Raise a query
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="font-medium text-ink-900">Raise a query on this month</p>
            <p className="mt-0.5 text-sm text-ink-500">
              Tick the rows you want looked at — at least one. You get one
              query per month, so put everything in this one.
            </p>
          </div>

          {error && <Alert kind="error">{error}</Alert>}

          <div className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {items.map(item => {
              const on = !!picked[item.id]
              return (
                <div key={item.id} className="p-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-cyrixRed-600"
                      checked={on}
                      onChange={() => toggle(item)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink-900">
                        {item.kra}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-500">
                        Worth {item.weightage} · your manager scored{' '}
                        {item.manager_score?.toFixed(2) ?? '—'}
                        {item.self_score !== null && ` · you claimed ${item.self_score.toFixed(2)}`}
                      </span>
                    </span>
                  </label>

                  {on && (
                    <div className="mt-3 space-y-2 pl-7">
                      <div className="flex flex-wrap gap-2">
                        {(['clarification', 'disagreement'] as const).map(k => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => patch(item.id, { kind: k })}
                            className={clsx(
                              'btn-press rounded-lg px-3 py-1.5 text-xs font-medium ring-1',
                              picked[item.id].kind === k
                                ? 'bg-ink-900 text-onInk ring-ink-900'
                                : 'bg-surface text-ink-600 ring-ink-200 hover:bg-ink-50',
                            )}
                          >
                            {k === 'clarification'
                              ? 'Explain this to me'
                              : 'I think this is wrong'}
                          </button>
                        ))}
                      </div>
                      {/* Core values is one scored row carrying five
                          separate judgements, so querying "core values"
                          tells the manager nothing they can act on —
                          they cannot see whether the argument is about
                          Trust or about Speed of Response. Ticking the
                          ones you mean is the difference between a
                          complaint and a question. */}
                      {item.section === 'core_values' && coreValueNames.length > 0 && (
                        <div className="rounded-lg bg-surface p-2.5 ring-1 ring-ink-200">
                          <p className="mb-1.5 text-xs font-medium text-ink-600">
                            Which ones? (optional)
                          </p>
                          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                            {coreValueNames.map(name => {
                              const on = (picked[item.id].sub_items ?? []).includes(name)
                              return (
                                <label
                                  key={name}
                                  className="flex cursor-pointer items-center gap-1.5 text-xs text-ink-700"
                                >
                                  <input
                                    type="checkbox"
                                    className="h-3.5 w-3.5 accent-cyrixRed-600"
                                    checked={on}
                                    onChange={() => {
                                      const cur = picked[item.id].sub_items ?? []
                                      patch(item.id, {
                                        sub_items: on
                                          ? cur.filter(n => n !== name)
                                          : [...cur, name],
                                      })
                                    }}
                                  />
                                  {name}
                                </label>
                              )
                            })}
                          </div>
                        </div>
                      )}
                      <textarea
                        rows={2}
                        className="input"
                        value={picked[item.id].note ?? ''}
                        onChange={e => patch(item.id, { note: e.target.value })}
                        placeholder={
                          picked[item.id].kind === 'disagreement'
                            ? 'e.g. The service log shows 53 repairs, not 48'
                            : 'e.g. What was counted here?'
                        }
                      />
                      <label className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                        <span className="btn-secondary !px-2.5 !py-1.5 !text-xs">
                          <Paperclip className="h-3.5 w-3.5" /> Attach proof
                        </span>
                        <input
                          type="file"
                          className="hidden"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls"
                          onChange={e =>
                            patch(item.id, { file: e.target.files?.[0] ?? null })}
                        />
                        {picked[item.id].file
                          ? <span className="text-ink-700">{picked[item.id].file!.name}</span>
                          : <span>Optional · PDF, image or spreadsheet, up to 5 MB</span>}
                      </label>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div>
            <label className="label text-xs" htmlFor="query-note">
              Anything else (optional)
            </label>
            <textarea
              id="query-note"
              rows={2}
              className="input"
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="Context for your manager"
            />
          </div>

          <p className="text-xs text-ink-400">
            Your manager is notified, and the month cannot be finalised until
            they reply. Anything you attach is deleted once the {state.window_days}{' '}
            days are up and the query has been answered.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={submit}
              disabled={chosen.length === 0 || raise.isPending}
              className="btn-primary"
            >
              {raise.isPending && <Spinner className="h-4 w-4" />}
              Send to my manager
              {chosen.length > 0 && ` · ${chosen.length} row${chosen.length === 1 ? '' : 's'}`}
            </button>
            <button
              onClick={() => { setOpen(false); setPicked({}); setError(null) }}
              className="btn-secondary"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Which of this row's alternatives is being measured this month.
 *
 * Changing it clears whatever figure was entered, because that number
 * was an answer to a different question — carrying it over silently is
 * how a target of 100 ends up scored against a figure counted for
 * something else entirely.
 */
function AlternatePicker({
  item, alternates, editable, onError,
}: {
  item: KpiSubmissionItem
  alternates: Alternate[]
  editable: boolean
  onError: (msg: string) => void
}) {
  const pick = useUseAlternate()
  if (alternates.length === 0) return null

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-ink-50 p-2.5">
      <Shuffle className="h-3.5 w-3.5 shrink-0 text-ink-400" />
      <label className="text-xs font-medium text-ink-600" htmlFor={`alt-${item.id}`}>
        This month this row is
      </label>
      <select
        id={`alt-${item.id}`}
        className="input w-auto min-w-48 flex-1 bg-surface py-1.5 text-sm"
        disabled={!editable || pick.isPending}
        value={item.alternate_id ?? ''}
        onChange={async e => {
          try {
            await pick.mutateAsync({
              itemId: item.id,
              alternateId: e.target.value || null,
            })
          } catch (err) {
            onError(err instanceof Error ? err.message : 'Could not switch that row.')
          }
        }}
      >
        <option value="">{item.kra}</option>
        {alternates.map(a => (
          <option key={a.id} value={a.id}>{a.kra || 'Alternative'}</option>
        ))}
      </select>
      {editable && (
        <span className="text-xs text-ink-400">
          Changing this clears what you have entered on the row.
        </span>
      )}
    </div>
  )
}

/*
  Back to wherever this month was opened from.

  It always said "Back to dashboard" and always went there, but a month
  is reached from two places: the dashboard's current-month tile, and the
  View link on Assessments. Somebody working down the year from
  Assessments was returned to the dashboard after every month and had to
  navigate back to the list to open the next one.

  The origin travels with the navigation as a key rather than a path or a
  label, so a caller says where the person came from and this decides how
  that place is named — one page owning its own wording. Anything else,
  including a link pasted in from outside with no history behind it,
  falls back to the dashboard.
*/
const CAME_FROM = {
  history: { to: '/history', label: 'Back to assessments' },
} as const

function BackLink() {
  const { state } = useLocation()
  const key = (state as { from?: string } | null)?.from
  const from = (key && key in CAME_FROM ? CAME_FROM[key as keyof typeof CAME_FROM] : null)
    ?? { to: '/', label: 'Back to dashboard' }
  return (
    <Link to={from.to} className="inline-flex items-center gap-1.5 text-sm text-ink-600 hover:text-ink-900">
      <ArrowLeft className="h-4 w-4" /> {from.label}
    </Link>
  )
}

/** Tells the person entering a number which direction is good. */
/**
 * A result that looks like a score: at most the row's weightage, against a
 * target well above it, and under half of that target — 8 typed against a
 * target of 100 on a row worth 10. Asked about, not refused: it can be a
 * true result, and the person knows.
 */
function ScoreForResult({ achieved, target, weightage }: { achieved: string; target: string; weightage: number }) {
  const a = Number(achieved), t = Number(target), w = Number(weightage)
  if (achieved.trim() === '' || target.trim() === '' || !Number.isFinite(a) || !Number.isFinite(t)) return null
  if (!(a > 0 && a <= w && t > w * 2 && a < t * 0.5)) return null
  return (
    <p className="mt-2 text-xs text-amber-700">
      {a} of {t} — is that the result? Enter what you reached against the target, not your score. The score out of {w} is worked out from it.
    </p>
  )
}

/** How long a row's note may be: a few sentences, said once. */
const NOTE_MAX = 500

/**
 * A note against one row: why the figure is what it is, in the person's own
 * words — optional (management, 3 Oct, through the user: "against each kra,
 * provide them a text box to justify or explain why they scored that much
 * but not mandatory field").
 *
 * Out of the way until it is wanted. A box under every KRA would double the
 * height of a month on a phone and read as one more field to fill; a quiet
 * "Add a note" keeps every row the shape it was, on a phone and on a
 * computer, and opens a box the full width of the row when pressed. Left
 * empty, it folds away again. Once the month is sent, it is a quotation —
 * read by the manager beside the figure it explains (ScoreSubmission).
 */
function RowNote({ id, value, editable, open, setOpen, onChange }: {
  id: string
  value: string
  editable: boolean
  open: boolean
  setOpen: (open: boolean) => void
  onChange: (v: string) => void
}) {
  const box = useRef<HTMLTextAreaElement>(null)
  // Grows with what is typed, so a note is read whole rather than scrolled inside a box.
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value, open])

  if (!editable) {
    if (!value.trim()) return null
    return (
      <figure className="mt-3 rounded-lg border-l-2 border-violet-400 bg-violet-50 px-3 py-2">
        <figcaption className="text-xs font-medium text-violet-700">Your note</figcaption>
        <p className="mt-0.5 whitespace-pre-line break-words text-sm text-ink-700">{value}</p>
      </figure>
    )
  }
  // Closed and empty: the button is in the score row.
  if (!open && !value) return null
  return (
    <div className="mt-3">
      <label className="label text-xs !text-violet-700" htmlFor={`note-${id}`}>Your note</label>
      <textarea
        ref={box}
        id={`note-${id}`}
        rows={2}
        maxLength={NOTE_MAX}
        autoFocus={open && !value}
        className="input resize-none leading-relaxed focus:!border-violet-400 focus:!ring-violet-400/30"
        value={value}
        onChange={e => onChange(e.target.value)}
        onBlur={() => { if (!value.trim()) { onChange(''); setOpen(false) } }}
        placeholder="What explains this figure — what helped, what held it back. Your manager reads it when scoring."
      />
      {value.length > NOTE_MAX - 100 && (
        <p className="mt-1 text-right text-xs tabular-nums text-ink-400">{value.length}/{NOTE_MAX}</p>
      )}
    </div>
  )
}

function RuleHint({
  rule, weightage, params,
}: {
  rule: ScoringRule
  weightage: number
  params: RuleParams
}) {
  // Only what can carry a row past its weightage or below zero. The direction is the arrow in the
  // % badge and the plain cap went with the sentence (the user, 12 Nov: "do we need this?").
  return <RuleTraits rule={rule} weightage={weightage} params={params} skip={['higher', 'lower', 'capped']} className="mt-2" />
}

/** How the manager's score differs from mine, and the figure the manager used. */
function ScoreChange({ item, mine }: { item: { manager_score: number | null; manager_achieved: number | null; self_achieved: number | null }; mine: number | null }) {
  const theirs = item.manager_score
  if (mine == null || theirs == null) return null
  const diff = Math.round((Number(theirs) - Number(mine)) * 100) / 100
  if (diff === 0) return null
  const down = diff < 0
  const figureChanged = item.manager_achieved != null
    && item.self_achieved != null
    && Number(item.manager_achieved) !== Number(item.self_achieved)
  return (
    <span className={clsx(
      'text-xs font-medium',
      down ? 'text-cyrixRed-700' : 'text-emerald-700',
    )}>
      {down ? '▼ Reduced' : '▲ Raised'} by {Math.abs(diff).toFixed(2)}
      {figureChanged && (
        <span className="font-normal text-ink-500">
          {' '}· Manager entered {Number(item.manager_achieved)}
        </span>
      )}
    </span>
  )
}
