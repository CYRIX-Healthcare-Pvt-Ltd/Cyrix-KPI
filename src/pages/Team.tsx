import { useState, useMemo, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import {
  Users, ChevronRight, Download, BarChart3, UserMinus, Spline, X, ImageOff, AlertCircle,
  FileSpreadsheet,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { exportReporteesZip } from '@/lib/exportReportees'
import {
  useTeamMonth, useTeamSubmissions, useRemovalAction, useRemoveAvatar, useRemovalRequests,
  useSettleDueMonths, useOpenQueryMonths, useTeamSubtree, useManagerInbox, currentFy,
} from '@/lib/queries'
import type { ManagerInbox } from '@/lib/queries'
import { monthLabel, currentReportingMonth } from '@/lib/fy'
import { exportKpiScores } from '@/lib/export'
import {
  PageLoader, ScorePill, StatusBadge, EmptyState, Alert, Spinner,
} from '@/components/ui'
import { ScoreHeader, ActionBar } from '@/components/analysis'
import { teamAverages, bandFor } from '@/lib/bands'
import { useIsDark } from '@/lib/isDark'
import Avatar from '@/components/Avatar'
import TeamDrill, { ViewTeamButton } from '@/components/TeamDrill'
import { useAmbientScore } from '@/contexts/ScoreThemeContext'
import type { KpiSubmission, KpiAssignment, Employee } from '@/types/db'

/** "6 months to score · Apr – Sep", or "Nov-26 to score" for one. */
function waitingLine(subs: KpiSubmission[]): string {
  const ms = subs.map(s => s.period_month).sort()
  if (ms.length === 1) return `${monthLabel(ms[0])} to score`
  const first = ms[0]
  const last = ms[ms.length - 1]
  const range = first.slice(0, 4) === last.slice(0, 4)
    ? `${monthLabel(first).slice(0, 3)} – ${monthLabel(last).slice(0, 3)}`
    : `${monthLabel(first)} – ${monthLabel(last)}`
  return `${ms.length} months to score · ${range}`
}

/** A phone's row of three tools: icon over a short word, so all three fit one row. */
const PHONE_TOOL = 'max-sm:flex-col max-sm:!gap-1 max-sm:!px-1 max-sm:!py-2 max-sm:!text-xs'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** "15 scores waiting · 1 KPI to approve" — only what there is. Scores, not months: "15 months" across four people
 *  read like more than a year (the user, 14 Dec: "15 months correct term?"). One person's row keeps months. */
function waitingTitle(c: ManagerInbox['counts']): string {
  return [
    c.score && plural(c.score, 'score') + ' waiting',
    c.kpi && plural(c.kpi, 'KPI') + ' to approve',
    c.request && plural(c.request, 'request'),
    c.question && plural(c.question, 'question'),
  ].filter(Boolean).join(' · ')
}

/** Whose, longest waiting first, each with how many: "Mahesh 7 · Anil 6 · 2 more". */
function whoWaits(inbox: ManagerInbox): string {
  const byPerson = new Map<string, { name: string; n: number }>()
  for (const r of inbox.rows) {
    const e = byPerson.get(r.person.id) ?? { name: r.person.full_name, n: 0 }
    e.n += r.items.length
    byPerson.set(r.person.id, e)
  }
  const all = [...byPerson.values()]
  const shown = all.slice(0, 5).map(e => `${e.name} ${e.n}`)
  if (all.length > 5) shown.push(`${all.length - 5} more`)
  return shown.join(' · ')
}

const SCORED = new Set(['scored', 'finalized'])

/**
 * The filter's own idea of status, which is coarser than the database's.
 *
 * A manager looking down a list wants four groups, not six: a month that
 * has been scored and one that has since been finalised are the same
 * answer to "is this done", and no submission row at all and a draft
 * one are both "they have not sent it".
 */
type StatusKey = 'all' | 'not_started' | 'draft' | 'submitted' | 'scored'

function statusKeyOf(status: string | null): Exclude<StatusKey, 'all'> {
  if (!status) return 'not_started'
  if (SCORED.has(status)) return 'scored'
  if (status === 'submitted') return 'submitted'
  // 'returned' sits with draft: it is back in their hands either way.
  return 'draft'
}

/**
 * The same colours the badges use, so the filter and the rows it filters
 * are obviously the same idea. Every ramp flips with the theme.
 */
const STATUS_FILTERS: { key: StatusKey; label: string; activeCls: string }[] = [
  { key: 'all',         label: 'All',             activeCls: 'bg-ink-800 text-onInk' },
  { key: 'not_started', label: 'Not started',     activeCls: 'bg-ink-300 text-ink-900' },
  { key: 'draft',       label: 'Draft',           activeCls: 'bg-violet-200 text-violet-900' },
  { key: 'submitted',   label: 'To score',        activeCls: 'bg-amber-200 text-amber-900' },
  { key: 'scored',      label: 'Scored',          activeCls: 'bg-emerald-200 text-emerald-900' },
]

/** The arrow on a hovered row takes the colours of that person's score pill (the user, 12 Nov). Written out so
 *  Tailwind sees every class. */
const ARROW_HOVER: Record<string, string> = {
  excellent: 'group-hover:bg-emerald-100 group-hover:text-emerald-900',
  veryGood: 'group-hover:bg-green-100 group-hover:text-green-800',
  good: 'group-hover:bg-lime-100 group-hover:text-lime-900',
  satisfactory: 'group-hover:bg-amber-100 group-hover:text-amber-800',
  poor: 'group-hover:bg-cyrixRed-100 group-hover:text-cyrixRed-800',
}

export default function Team() {
  const { employee } = useAuth()
  const navigate = useNavigate()
  const dark = useIsDark()
  const fy = currentFy()
  /*
    The month people are reporting on, and no picker to change it.

    The picker only ever changed which month's badges and scores the rows
    wore. Everything waiting on this manager is named on its own row
    whatever the month, and with a picker on August the "Waiting for my
    score" tile read 0 above a first row still waiting on July. Looking
    back at a month is Team analysis, which filters by month, or the
    person's own page, which lists every month.
  */
  const month = currentReportingMonth()
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null)
  // A removal already asked for shows on the person, so the manager need not ask HR (the user, 14 Oct).
  const { data: pendingRemovals } = useRemovalRequests('pending')
  const removalAsked = new Map((pendingRemovals ?? []).map(r => [r.request.employee_id, r.request.created_at]))
  const [peek, setPeek] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusKey>('all')
  /** Whose team is being looked into, null when nobody's. */
  const [drill, setDrill] = useState<{ id: string; name: string } | null>(null)
  const [askScope, setAskScope] = useState(false)
  const [photoFor, setPhotoFor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Export to Excel: the summary as before, or one workbook per reportee in a zip (the user, 14 Oct).
  const [exportKind, setExportKind] = useState<'summary' | 'zip'>('summary')
  const [exportMenu, setExportMenu] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /*
    Seeded from the navigation, so a manager who has just scored somebody
    is told so where the eye lands — beside the row that has changed —
    rather than on the form they have already left. Same pattern as
    MyHistory, which does this for the team member's own submission.
  */
  const arrived = (useLocation().state as { notice?: string } | null)?.notice
  const [notice, setNotice] = useState<string | null>(arrived ?? null)
  /** Whose waiting months the Score button is asking about, when several. */
  const [monthPickFor, setMonthPickFor] = useState<Employee | null>(null)

  const { data, isLoading } = useTeamMonth(employee?.id, month, fy)
  // What is waiting for this manager — the same query as the Approvals tab's count.
  const { data: inbox } = useManagerInbox(employee?.id, fy)
  // Months close on the company closing date rather than by somebody
  // pressing a button, and nothing schedules that — so reading this
  // screen is what settles anything now due.
  useSettleDueMonths(true)
  // Which of these months have a question hanging over them.
  const { data: queried } = useOpenQueryMonths(true)
  const ids = useMemo(() => (data?.team ?? []).map(t => t.id), [data])
  const { data: allSubs } = useTeamSubmissions(ids.length ? ids : undefined, fy)
  // Only for the report counts and the 'everyone under me' figure. The
  // list itself still comes from useTeamMonth, which is the query the
  // rest of this page is built on.
  const { data: subtree } = useTeamSubtree(fy, month, null)

  const team = data?.team ?? []
  const subsById = new Map((data?.submissions ?? []).map(s => [s.employee_id, s]))
  const assignById = new Map((data?.assignments ?? []).map(a => [a.employee_id, a]))

  /** Team average across the year — drives the page's colour. */
  const teamAvg = useMemo(() => {
    const scored = (allSubs ?? []).filter(s => SCORED.has(s.status) && s.final_total_score !== null)
    if (scored.length === 0) return null
    const byPerson = new Map<string, number[]>()
    for (const s of scored) {
      const list = byPerson.get(s.employee_id) ?? []
      list.push(s.final_total_score!)
      byPerson.set(s.employee_id, list)
    }
    const perPerson = [...byPerson.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length)
    return Math.round((perPerson.reduce((a, b) => a + b, 0) / perPerson.length) * 10) / 10
  }, [allSubs])

  /**
   * Everyone waiting on this manager, in every month of the year.
   *
   * The banner used to read one month only, which meant a submission sat
   * unseen once the screen had moved on from its month — an August
   * assessment still waiting in October was invisible on the screen
   * built to catch it. The manager's answer to "is anything waiting on
   * me" cannot depend on which month the list happens to show.
   *
   * Oldest first: the one that has been waiting longest is the one
   * holding somebody up.
   */
  const pending = useMemo(() => {
    const byId = new Map((data?.team ?? []).map(t => [t.id, t]))
    return (allSubs ?? [])
      .filter(s => s.status === 'submitted' && byId.has(s.employee_id))
      .sort((a, b) => a.period_month.localeCompare(b.period_month))
      .map(s => ({ sub: s, person: byId.get(s.employee_id)! }))
  }, [allSubs, data])

  /**
   * Each person's months waiting on this manager, oldest first.
   *
   * Shown on their own row, so somebody with three months outstanding
   * shows all three rather than only the month the list is showing. The
   * amber note that counted "other months" is gone; this is where that
   * information lives now, beside the name it belongs to.
   */
  const pendingById = useMemo(() => {
    const byId = new Map<string, KpiSubmission[]>()
    for (const { sub } of pending) {
      byId.set(sub.employee_id, [...(byId.get(sub.employee_id) ?? []), sub])
    }
    return byId
  }, [pending])

  /** How many people are below this manager, beyond their own reports. */
  const wholeLine = subtree?.length ?? 0
  const reportsById = useMemo(
    () => new Map((subtree ?? []).filter(r => r.depth === 1).map(r => [r.employee_id, r.direct_reports])),
    [subtree],
  )
  /**
   * How each of those teams is doing this month, which is what colours
   * the way into it. Same query as the counts — the whole line is
   * already here, so this costs one pass over rows the page has.
   */
  const teamAvgById = useMemo(() => teamAverages(subtree ?? []), [subtree])
  /**
   * This manager's direct reports and every manager in the line below — someone with a team of their own, or
   * whose designation says Manager though nobody reports to them in KPI (the user, 22 Oct: E165, a Project
   * Technical Manager under Mohandas, was missing; "merge it, my direct reports + all managers is enough").
   */
  const teamAndManagers = useMemo(() => (subtree ?? []).filter(r => r.depth === 1 || r.direct_reports > 0 || /manager/i.test(r.designation ?? '')), [subtree])

  /**
   * The file, for one of two audiences once the line goes deeper than one rung.
   *
   * 'managers' is this manager, their direct reports and every manager in the line below (the user, 22 Oct:
   * "all managers under Mohandas and himself"): the whole line's figures, kept to those, with their own.
   *
   * 'direct' is built from what this page already holds. 'deep' cannot
   * be: the row policy on submissions is a single hop, so reading the
   * table for a division would come back quietly short rather than
   * refused. That one goes through the function that checks ancestry and
   * returns the whole line (migration 0083).
   */
  const download = async (scope: 'direct' | 'deep' | 'managers', kind: 'summary' | 'zip' = exportKind) => {
    setBusy(true); setError(null); setAskScope(false)
    try {
      if (kind === 'zip') {
        let people: Employee[] = team
        if (scope === 'managers') {
          people = [
            ...(employee ? [employee] : []),
            ...teamAndManagers.filter(r => r.employee_id !== employee?.id).map(r => ({ id: r.employee_id, ecode: r.ecode, full_name: r.full_name } as Employee)),
          ]
          await exportReporteesZip(people, fy, `Cyra-KPI-team-and-managers-${fy}.zip`)
          return
        }
        if (scope === 'deep') {
          const { data, error: rpcError } = await supabase.rpc('team_subtree_scores', { p_fy: fy, p_root: null, p_deep: true })
          if (rpcError) throw new Error(rpcError.message)
          const seen = new Map<string, Employee>()
          for (const raw of (data ?? []) as Array<Record<string, unknown> & { employee_id: string }>) {
            if (!seen.has(raw.employee_id)) seen.set(raw.employee_id, { id: raw.employee_id, ecode: raw.ecode, full_name: raw.full_name } as Employee)
          }
          people = [...seen.values()]
        }
        await exportReporteesZip(people, fy, `Cyra-KPI-reportees-${fy}.zip`)
        return
      }
      if (scope === 'direct') {
        const byEmp = new Map<string, typeof allSubs>()
        for (const s of allSubs ?? []) {
          const list = byEmp.get(s.employee_id) ?? []
          list!.push(s)
          byEmp.set(s.employee_id, list)
        }
        await exportKpiScores(
          team.map(employee => ({ employee, submissions: byEmp.get(employee.id) ?? [] })),
          fy,
          `Cyrix-KPI-my-team-${fy}.xlsx`,
        )
      } else {
        const { data, error: rpcError } = await supabase.rpc('team_subtree_scores', {
          p_fy: fy, p_root: null, p_deep: true,
        })
        if (rpcError) throw new Error(rpcError.message)
        type Flat = Record<string, unknown> & { employee_id: string; period_month: string | null }
        const grouped = new Map<string, { employee: Employee; submissions: KpiSubmission[] }>()
        for (const raw of (data ?? []) as Flat[]) {
          let entry = grouped.get(raw.employee_id)
          if (!entry) {
            entry = {
              employee: {
                id: raw.employee_id,
                ecode: raw.ecode as string,
                full_name: raw.full_name as string,
                designation: raw.designation as string | null,
                department: raw.department as string | null,
              } as Employee,
              submissions: [],
            }
            grouped.set(raw.employee_id, entry)
          }
          // A person with no submission still comes back, once, with a
          // null month — they belong in the file as an empty row rather
          // than being left out of their own division's export.
          if (raw.period_month) entry.submissions.push(raw as unknown as KpiSubmission)
        }
        if (scope === 'managers') {
          const keep = new Set(teamAndManagers.map(r => r.employee_id))
          const rows = [...grouped.values()].filter(x => keep.has(x.employee.id) && x.employee.id !== employee?.id)
          // This manager's own months first: their own row is theirs to read.
          if (employee) {
            const { data: mine, error: mineError } = await supabase.from('kpi_submissions').select('*').eq('employee_id', employee.id).eq('financial_year', fy)
            if (mineError) throw new Error(mineError.message)
            rows.unshift({ employee, submissions: (mine ?? []) as KpiSubmission[] })
          }
          await exportKpiScores(rows, fy, `Cyrix-KPI-team-and-managers-${fy}.xlsx`)
          return
        }
        await exportKpiScores([...grouped.values()], fy, `Cyrix-KPI-whole-team-${fy}.xlsx`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the export.')
    } finally {
      setBusy(false)
    }
  }

  // On the team screens the chrome follows the team's average, not the
  // manager's own score.
  useAmbientScore(teamAvg)

  if (isLoading) return <PageLoader />

  if (team.length === 0) {
    return (
      <EmptyState icon={Users} title="No team members">
        Nobody currently reports to you.
      </EmptyState>
    )
  }

  /**
   * Does this person belong under a filter?
   *
   * "To score" is anyone with a month waiting, whichever month, so it
   * finds the same people as the amber rows. Read off the month the rows
   * show, it came up empty — and hid its own button — while a July month
   * sat waiting on the first row. The rest are that month's own status.
   * A person can sit under two chips and that is fine (the user, 14 Dec:
   * "count no issue").
   */
  const inFilter = (memberId: string, key: StatusKey) =>
    key === 'all' ? true
      : key === 'submitted' ? pendingById.has(memberId)
      : statusKeyOf(subsById.get(memberId)?.status ?? null) === key

  /** Team analysis, KPI templates and Excel: beside the chips on a computer, after the list on a phone (the user,
   *  14 Dec: "move this to after bottom of list", "in phone only"). There the Excel menu opens upwards. */
  const tools = (menuUp: boolean) => (
    <>
      <Link to="/team/analysis" className={clsx('btn-analysis', PHONE_TOOL)}>
        <BarChart3 className="h-4 w-4" />
        <span className="sm:hidden">Analysis</span><span className="hidden sm:inline">Team analysis</span>
      </Link>
      {/* Quiet, beside two filled buttons, because it is the one thing
          here nobody does weekly: templates are written once and used
          every time somebody joins. A third saturated colour would make
          this row a rainbow and say all three matter equally. */}
      <Link to="/team/templates" className={clsx('btn-secondary whitespace-nowrap', PHONE_TOOL)}>
        <FileSpreadsheet className="h-4 w-4" />
        <span className="sm:hidden">Templates</span><span className="hidden sm:inline">KPI templates</span>
      </Link>
      <div className="relative">
        <button
          onClick={() => setExportMenu(v => !v)}
          className={clsx('btn-excel w-full', PHONE_TOOL)}
          disabled={busy}
          aria-expanded={exportMenu}
        >
          {busy ? <Spinner className="h-4 w-4" /> : <Download className="h-4 w-4" />}
          <span className="sm:hidden">Excel</span><span className="hidden sm:inline">Export to Excel</span>
        </button>
        {exportMenu && (
          <div className={clsx('absolute right-0 z-20 w-64 overflow-hidden rounded-xl border border-ink-200 bg-surface shadow-lg', menuUp ? 'bottom-full mb-1' : 'mt-1')} role="menu">
            {([['summary', 'Summary report'], ['zip', "Team members' KPIs (zip)"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="menuitem" className="block w-full px-4 py-2.5 text-left text-sm text-ink-800 hover:bg-ink-100"
                onClick={() => {
                  setExportMenu(false); setExportKind(k)
                  if (wholeLine > team.length) setAskScope(true)
                  else void download('direct', k)
                }}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )

  return (
    <div className="space-y-5">
      <ScoreHeader
        title="My team"
        // Just the count (the user, 12 Nov).
        subtitle={`${team.length} member${team.length === 1 ? '' : 's'}`}
        score={teamAvg}
        scoreLabel="Team average"
        compact
      />

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      {/*
        Directly under the team card: what is waiting for this manager, whose, and one press to Approvals
        (Joy sir, 14 Dec). It used to open a list of people here, then a list of months — three presses
        before a score. One slim row now, the whole row the press.
      */}
      {inbox && inbox.total > 0 && (
        <ActionBar
          title={waitingTitle(inbox.counts)}
          body={whoWaits(inbox)}
          to="/approvals"
          cta="Open approvals"
        />
      )}

      {/*
        Short (Joy sir, 14 Dec, called the top of this page useless; the user: "can we short it?"). The four
        tiles are gone — the band is on the team card, what waits on the bar above, and the rest are the
        counts on these chips — and the three tools share the chips' row on a computer. On a phone they are one
        row of three, short words, after the list. The chips narrow the list; each carries its count, so an
        empty one can be seen to be empty without being opened.
      */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* One row on a phone, edge to edge: each chip grows, so the first starts at the left edge and the last ends
            at the right (the user, 14 Dec: "stretch, ends should start from end"). A fifth chip that will not fit
            slides sideways rather than starting a second row. */}
        <div className="nav-scroll flex items-center gap-1 overflow-x-auto sm:flex-wrap sm:gap-1.5 sm:overflow-visible">
          {STATUS_FILTERS.map(f => {
            const n = team.filter(m => inFilter(m.id, f.key)).length
            if (f.key !== 'all' && n === 0) return null
            const count = f.key === 'all' ? team.length : n
            return (
              <button
                key={f.key}
                onClick={() => setStatusFilter(f.key)}
                aria-pressed={statusFilter === f.key}
                className={clsx(
                  'badge shrink-0 cursor-pointer whitespace-nowrap transition-colors max-sm:grow max-sm:justify-center max-sm:px-2',
                  statusFilter === f.key
                    ? f.activeCls
                    : 'bg-ink-100 text-ink-600 hover:bg-ink-200',
                )}
              >
                {f.label}
                <span className="ml-1 tabular-nums opacity-70 sm:ml-1.5">{count}</span>
              </button>
            )
          })}
        </div>
        <div className="hidden gap-2 sm:flex sm:shrink-0">{tools(false)}</div>
      </div>

      {peek && (
        <MemberPeek
          member={team.find(t => t.id === peek)!}
          sub={subsById.get(peek)}
          assign={assignById.get(peek)}
          month={month}
          queried={queried}
          onClose={() => setPeek(null)}
          onRemovePhoto={() => { setPeek(null); setPhotoFor(peek) }}
        />
      )}

      {photoFor && (
        <PhotoRemovalForm
          member={team.find(t => t.id === photoFor)!}
          onClose={() => setPhotoFor(null)}
          onDone={name => {
            setPhotoFor(null)
            setNotice(`${name}'s photo has been removed. They are told why.`)
          }}
        />
      )}

      {removing && (
        <RemovalForm
          employeeId={removing.id}
          name={removing.name}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null)
            setNotice(`Removal request for ${removing.name} sent to HR.`)
          }}
        />
      )}

      {/*
        Whoever is waiting on this manager comes first.

        The list was alphabetical, so a submission needing a score sat
        wherever the name fell -- somewhere down a list of two hundred, in
        a row that looked like every other row. The count at the top said
        how many were waiting and the list would not say which. Order and
        a marking on the row itself are what answer that; the count only
        ever raised the question.
      */}
      {/* Each person their own box, as the KRAs on the month page (the user, 12 Nov). */}
      <div className="space-y-2">
        {[...team]
          .filter(m => inFilter(m.id, statusFilter))
          .sort((a, b) => {
            // Anyone waiting on a score in any month first, the oldest
            // month at the top; everybody else keeps name order.
            //
            // Compared as plain strings, not with localeCompare. The first
            // version gave everyone else a "~" to sort after the dates, and
            // collation puts punctuation before digits, so the people
            // waiting sank to the bottom of the list instead of leading it.
            const x = pendingById.get(a.id)?.[0]?.period_month ?? null
            const y = pendingById.get(b.id)?.[0]?.period_month ?? null
            if (x === y) return 0
            if (x === null) return 1
            if (y === null) return -1
            return x < y ? -1 : 1
          })
          .map(member => {
          const sub = subsById.get(member.id)
          const assign = assignById.get(member.id)
          // Every month this person is waiting on, not only the one on screen.
          const waitingSubs = pendingById.get(member.id) ?? []
          // The month this KPI begins, when that is still ahead of the
          // month being shown — null the rest of the time, which is most
          // of the time.
          const startsLater = assign?.starts_from && month < assign.starts_from
            ? assign.starts_from
            : null

          return (
            <div
              key={member.id}
              // The face and the name open the quick look; anywhere else on the row is the arrow (the user, 12 Nov).
              onClick={e => {
                if ((e.target as HTMLElement).closest('button, a, select, input')) return
                navigate(`/team/${member.id}`)
              }}
              className={clsx(
                'group cursor-pointer',
                // One line on a phone too: the score beside the name, the split under the name (the user, 12 Nov).
                'card flex items-center gap-2 overflow-hidden px-3 py-3 sm:gap-3 sm:p-4',
                // Tinted and edged where the manager is the one holding
                // things up, so the row is findable while scrolling rather
                // than only once it is read.
                waitingSubs.length > 0
                  ? 'border-l-4 border-amber-500 bg-amber-50/60 pl-3 hover:bg-amber-50'
                  : sub?.final_total_score != null ? '' : 'hover:bg-ink-100',
                'relative isolate transition-colors',
              )}
            >
              {/* A light wash of the score's own colour at the score's end; fainter in dark mode, where it was too much
                  (the user, 12 Nov). */}
              {waitingSubs.length === 0 && sub?.final_total_score != null && (
                // Under the pointer the wash deepens across the row in the same colour (the user, 12 Nov: "darken means
                // their score based one").
                <span aria-hidden
                  className={`pointer-events-none absolute inset-0 -z-10 bg-gradient-to-l ${bandFor(Number(sub.final_total_score))?.wash ?? ''} to-transparent opacity-[var(--w)] transition-opacity duration-200 group-hover:opacity-[var(--wh)]`}
                  style={{ '--w': dark ? 0.35 : 0.8, '--wh': 1 } as React.CSSProperties} />
              )}
              {/* The face and the name are one target, opening a quick
                  look rather than a page. The chevron beside them still
                  goes to the full record — a peek and a visit are
                  different intentions and deserve different buttons. */}
              <div className="min-w-0 flex-1">
                <button
                  onClick={e => {
                    // On a phone only the photo opens the quick look; the name opens the record (the user, 12 Nov).
                    if (window.matchMedia?.('(max-width: 639px)').matches && !(e.target as HTMLElement).closest('[data-avatar]')) {
                      navigate(`/team/${member.id}`)
                      return
                    }
                    setPeek(member.id)
                  }}
                  className="btn-press inline-flex max-w-full min-w-0 items-center gap-3 text-left"
                  aria-label={`Quick look at ${member.full_name}`}
                >
                  <span data-avatar className="shrink-0"><Avatar name={member.full_name} src={member.avatar} size="sm" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {/* The whole name on a phone, over two lines if it must (the user, 14 Dec: "name is important").
                          There the warning sign gives way: the amber row and its "to score" line say the same. */}
                      <span className="min-w-0 font-medium text-ink-900 [overflow-wrap:anywhere] sm:truncate">
                        {member.full_name}
                      </span>
                      {waitingSubs.length > 0 && (
                        <AlertCircle
                          className="h-4 w-4 shrink-0 text-amber-600 max-sm:hidden"
                          aria-label="Waiting for your score"
                        />
                      )}
                    </span>
                    <span className="block truncate text-xs text-ink-500">
                      {member.ecode}
                      {member.designation && ` · ${member.designation}`}
                    </span>
                    <span className="block sm:hidden">
                      <SectionSplit sub={sub} hasEsms={Number(assign?.esms_weight ?? 0) > 0} align="start" />
                    </span>
                    {assign?.status !== 'active' && (
                      <span className="mt-1 block text-xs text-amber-700">
                        KPI {assign ? assign.status.replace('_', ' ') : 'not set up'}
                      </span>
                    )}
                    {/* One line, not a chip a month: six months stood six chips tall on a phone (the user, 14 Dec).
                        Score beside it lists them. */}
                    {waitingSubs.length > 0 && (
                      <span className="mt-1 block text-xs font-medium text-amber-800">
                        {waitingLine(waitingSubs)}
                      </span>
                    )}
                  </span>
                </button>
              </div>

              {/*
                View team, then status, then the score.

                It sat after the score and appeared only on rows that had
                a team, so every row sized itself differently and the
                badges and figures wandered left and right down the list.
                The slot is here on every row now, empty where there is
                nobody to look at, which is what keeps the columns
                underneath each other.

                On a phone they are a line of their own, under the name.
                Side by side, every one of them kept its width and the name
                was left about thirty pixels: "Sr...", with "KPI not set up"
                over three lines. From 640px up this wrapper steps aside
                (display: contents) and the row is one line, as before.
              */}
              <div className="flex shrink-0 items-center gap-1 sm:contents">
                {/* Narrow and icon-only on a phone rather than hidden: a
                    manager reading this on the road still needs to get into
                    a report's team, and the count is the part that has to
                    survive the squeeze. Tinted by how that team is doing —
                    see ViewTeamButton. An empty slot only keeps columns in
                    line, and a phone has no columns, so there it goes. */}
                <div className={clsx(
                  'w-10 shrink-0 sm:w-[124px]',
                  (reportsById.get(member.id) ?? 0) === 0 && 'hidden sm:block',
                )}>
                  {(reportsById.get(member.id) ?? 0) > 0 && (
                    <ViewTeamButton
                      name={member.full_name}
                      count={reportsById.get(member.id) ?? 0}
                      average={teamAvgById.get(member.id) ?? null}
                      month={month}
                      onClick={() => setDrill({ id: member.id, name: member.full_name })}
                    />
                  )}
                </div>

                <div className="hidden w-36 shrink-0 text-right sm:block">
                  {startsLater ? (
                    <span className="badge bg-ink-100 text-ink-500">
                      From {monthLabel(startsLater)}
                    </span>
                  ) : (
                    <StatusBadge
                      status={sub?.status ?? null}
                      queried={!!sub && !!queried?.has(sub.id)}
                      whose={member.full_name.split(' ')[0]}
                    />
                  )}
                </div>

                {/* Its own width on a phone, where the line has room: a
                    fixed 96px broke "Job 22.0 Core 12.0" over two lines. */}
                <div className="shrink-0 text-right sm:w-32">
                  {/* Only once scored. The self total is the job role
                      alone now, so the fallback showed a figure that was
                      neither their score nor out of the same 100. */}
                  <ScorePill value={sub?.final_total_score ?? null} size="sm" />
                  <span className="hidden sm:block">
                    <SectionSplit
                      sub={sub}
                      hasEsms={Number(assign?.esms_weight ?? 0) > 0}
                    />
                  </span>
                </div>

                {/* Score whenever any month is waiting, not only the month
                    the row is showing. One goes straight in; several ask
                    which, rather than guessing. */}
                {/* A fixed width from 640px up. "Score 3", "Score" and a
                    chevron are three different widths, and with the name
                    taking whatever is left, each one pushed View team and
                    the status a different distance left on every row. */}
                <div className="flex shrink-0 justify-end sm:w-20">
                  {waitingSubs.length === 1 ? (
                    <Link
                      to={`/score/${waitingSubs[0].id}`}
                      className="btn-primary shrink-0 !px-3 !py-1.5 text-xs"
                    >
                      Score
                    </Link>
                  ) : waitingSubs.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setMonthPickFor(member)}
                      className="btn-primary shrink-0 !px-3 !py-1.5 text-xs"
                      aria-haspopup="dialog"
                      aria-label={`Score ${member.full_name}: ${waitingSubs.length} months waiting`}
                    >
                      Score <span className="hidden tabular-nums opacity-70 sm:inline">{waitingSubs.length}</span>
                    </button>
                  ) : (
                    <Link
                      to={`/team/${member.id}`}
                      className={clsx('shrink-0 btn-icon', ARROW_HOVER[bandFor(sub?.final_total_score ?? null)?.key ?? ''] ?? 'group-hover:bg-ink-100 group-hover:text-ink-900')}
                      aria-label={`View ${member.full_name}`}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>

                {removalAsked.has(member.id) ? (
                  <span className="badge shrink-0 bg-cyrixRed-50 text-cyrixRed-700" title="Waiting for HR">
                    <UserMinus className="h-3.5 w-3.5" /> Removal requested · {new Date(removalAsked.get(member.id)!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                  </span>
                ) : (
                <button
                  onClick={() => setRemoving({ id: member.id, name: member.full_name })}
                  className="shrink-0 rounded-lg p-2 text-ink-300 hover:bg-cyrixRed-50 hover:text-cyrixRed-700"
                  aria-label={`Request removal of ${member.full_name}`}
                  title="Request removal (resigned)"
                >
                  <UserMinus className="h-4 w-4" />
                </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* The tools after the list on a phone, so the list starts right under the chips (the user, 14 Dec). */}
      <div className="grid grid-cols-3 gap-2 sm:hidden">{tools(true)}</div>

      {/* No key for the colours — the ramp is the same one the scores
          wear all over the app and reads on its own. What does need
          saying is that these are two different figures in the same five
          colours: the page is the whole year, a button is one month. */}
      <p className="flex items-start gap-1.5 text-xs text-ink-400">
        <Spline className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          The page tint is your team's average for the year; a View team
          button is that team's own average for {monthLabel(month)}.
        </span>
      </p>

      {monthPickFor && (
        <ScoreMonthPicker
          person={monthPickFor}
          subs={pendingById.get(monthPickFor.id) ?? []}
          onClose={() => setMonthPickFor(null)}
        />
      )}

      {drill && (
        <TeamDrill
          root={drill}
          fy={fy}
          month={month}
          onClose={() => setDrill(null)}
        />
      )}

      {/*
        Two files, two audiences, and the counts are shown rather than
        described — "everyone under you" means nothing until it says 187.
      */}
      {askScope && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-shade/60 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-ink-200 bg-surface p-5 shadow-2xl">
            <div>
              <h4 className="font-semibold text-ink-900">Who should the file cover?</h4>
              <p className="mt-1 text-sm text-ink-600">
                Some of your team manage people of their own.
              </p>
            </div>

            <button
              onClick={() => download('managers')}
              className="w-full rounded-xl border border-ink-200 p-4 text-left hover:border-ink-400 hover:bg-ink-50"
            >
              <p className="font-medium text-ink-900">
                My team and all managers
                <span className="ml-2 tabular-nums text-ink-500">{teamAndManagers.filter(r => r.employee_id !== employee?.id).length + 1}</span>
              </p>
              <p className="mt-0.5 text-xs text-ink-500">
                You, your {team.length} direct reports and every manager under you.
              </p>
            </button>

            <button
              onClick={() => download('deep')}
              className="w-full rounded-xl border border-ink-200 p-4 text-left hover:border-ink-400 hover:bg-ink-50"
            >
              <p className="font-medium text-ink-900">
                Everyone under me
                <span className="ml-2 tabular-nums text-ink-500">{wholeLine}</span>
              </p>
              <p className="mt-0.5 text-xs text-ink-500">
                Their teams as well, all the way down.
              </p>
            </button>

            <div className="flex justify-end">
              <button onClick={() => setAskScope(false)} className="btn-secondary">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Everyone waiting on this manager's score, to choose from.
 *
 * "Start Scoring" used to open whoever sorted first, which decided the
 * order for a manager who knows better: who is quick to do, who has
 * chased twice, who sits at the next desk. One row a person, each of
 * their months a way straight into it, and how long each has waited so
 * the choice can be an informed one.
 */
/**
 * Which of somebody's waiting months to score, asked from their Score button.
 *
 * A small dialog rather than a menu hung off the button: the list sits in
 * a card that clips what overflows it, so a menu opened from the last row
 * would be cut off, and on a phone a dialog is the one shape that always
 * fits. Oldest month first, each saying how long it has waited.
 */
function ScoreMonthPicker({
  person, subs, onClose,
}: {
  person: Employee
  subs: KpiSubmission[]
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-shade/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="score-month-title"
        className="w-full max-w-sm space-y-4 rounded-2xl border border-ink-200 bg-surface p-5 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div>
          <h4 id="score-month-title" className="font-semibold text-ink-900">
            Score {person.full_name}
          </h4>
          <p className="mt-1 text-sm text-ink-600">
            {subs.length} months are waiting for your score. Which one?
          </p>
        </div>

        <div className="space-y-2">
          {subs.map(s => (
            <Link
              key={s.id}
              to={`/score/${s.id}`}
              className="flex items-center justify-between gap-3 rounded-xl border border-ink-200 px-4 py-3 hover:border-ink-400 hover:bg-ink-50"
            >
              <span className="font-medium text-ink-900">{monthLabel(s.period_month)}</span>
              {s.self_submitted_at && (
                <span className="text-xs text-ink-500">{waited(s.self_submitted_at)}</span>
              )}
            </Link>
          ))}
        </div>

        <div className="flex justify-end">
          <button onClick={onClose} className="btn-secondary">
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

/** How long a submission has sat waiting, in the words a manager would use. */
function waited(at: string): string {
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000)
  if (days <= 0) return 'sent today'
  return `${days} day${days === 1 ? '' : 's'} waiting`
}

/**
 * A quick look at one person, without leaving the list.
 *
 * The chevron beside each row already goes to their full record. Most of
 * the time a manager does not want the record — they want to remember
 * who this is and how the month is going, and a page load in and a page
 * load back for that is why nobody ever clicks.
 *
 * A dialog rather than a hover card: this list is used on a phone as
 * much as a desktop, and a hover card is nothing on a phone.
 */
function MemberPeek({
  member, sub, assign, month, queried, onClose, onRemovePhoto,
}: {
  member: Employee
  sub: KpiSubmission | undefined
  assign: KpiAssignment | undefined
  month: string
  /** Months with a question hanging over them — see useOpenQueryMonths. */
  queried: Set<string> | undefined
  onClose: () => void
  onRemovePhoto: () => void
}) {
  // Escape closes it, because a dialog that only closes by aiming at a
  // small × is a dialog people feel trapped in.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const esms = Number(assign?.esms_weight ?? 0)
  const final = sub ? SCORED.has(sub.status) : false
  const rows: Array<[string, React.ReactNode]> = [
    ['Employee code', member.ecode],
    ['Designation', member.designation],
    ['Department', member.department],
    ['Function', member.function_name],
    ['Grade', member.grade],
    // The badge rather than the raw column: status.replace('_', ' ') put
    // "active" and "pending approval" on screen in database spelling,
    // which is not what any of these are called anywhere else in the app.
    ['KPI for the year', assign
      ? <StatusBadge status={assign.status} kind="assignment" />
      : <span className="text-amber-700">Not set up</span>],
    ['KPI starts from', assign
      ? (assign.starts_from
          ? monthLabel(assign.starts_from)
          : <span className="text-amber-700">Not set yet</span>)
      : '—'],
  ]

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-shade/40 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`About ${member.full_name}`}
    >
      {/* Full width and bottom-anchored on a phone, a card on a desktop.
          Stops the click so tapping inside does not close it. */}
      <div
        className="animate-pop-in max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <Avatar name={member.full_name} src={member.avatar} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold text-ink-900">{member.full_name}</p>
            <p className="mt-0.5 text-sm text-ink-500">
              {member.designation ?? member.ecode}
            </p>
            <div className="mt-2">
              <StatusBadge
                status={sub?.status ?? null}
                queried={!!sub && !!queried?.has(sub.id)}
                whose={member.full_name.split(' ')[0]}
              />
            </div>
          </div>
          <button onClick={onClose} className="btn-icon shrink-0" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-ink-50 p-3">
          <p className="text-xs font-semibold uppercase tracking-label text-ink-400">
            {monthLabel(month)}
          </p>
          {/*
            Same correction as the dashboard tile, for the same reason.

            The self total is now the job role with core values counted
            as nought, because the person no longer rates those — so
            falling back to it showed a manager a number for their report
            that was neither the report's score nor out of the same 100.
            The section split underneath still shows what WAS submitted,
            which is the useful part and is honestly labelled.
          */}
          <div className="mt-2 flex items-baseline gap-3">
            {final
              ? <ScorePill value={sub?.final_total_score} size="lg" />
              : <span className="text-2xl font-semibold text-ink-300">—</span>}
            <SectionSplit sub={sub} hasEsms={esms > 0} />
          </div>
          {sub && !final && (
            <p className="mt-1.5 text-xs text-ink-500">
              {sub.status === 'submitted'
                ? 'Submitted — waiting for your score.'
                : 'Not scored yet.'}
            </p>
          )}
        </div>

        <dl className="mt-4 divide-y divide-ink-100 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline gap-4 py-2">
              <dt className="w-36 shrink-0 text-xs font-semibold uppercase tracking-label text-ink-500">
                {k}
              </dt>
              <dd className="min-w-0 flex-1 text-ink-900">
                {v ?? <span className="text-ink-300">—</span>}
              </dd>
            </div>
          ))}
        </dl>

        {/* A grid, not flex-wrap. Three buttons in a 448px dialog
            left one stranded on its own row at half width, which reads
            as a mistake; grid-fill gives an odd last child the full
            width so the shape is deliberate either way. */}
        <div className="grid-fill mt-4 grid grid-cols-2 gap-2">
          <Link to={`/team/${member.id}`} className="btn-primary">
            Full record <ChevronRight className="h-4 w-4" />
          </Link>
          {sub?.status === 'submitted' && (
            <Link to={`/score/${sub.id}`} className="btn-secondary">
              Score {monthLabel(month)}
            </Link>
          )}
          {member.avatar && (
            <button onClick={onRemovePhoto} className="btn-secondary !text-cyrixRed-700">
              <ImageOff className="h-4 w-4" /> Remove photo
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Taking a photo down.
 *
 * A reason is required, and the person is shown it on their own profile
 * — the screen they would go to in order to put another one up. A
 * picture that silently disappears is how somebody concludes the app
 * lost it.
 */
function PhotoRemovalForm({
  member, onClose, onDone,
}: {
  member: Employee
  onClose: () => void
  onDone: (name: string) => void
}) {
  const remove = useRemoveAvatar()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setError(null)
    try {
      await remove.mutateAsync({ employeeId: member.id, reason })
      onDone(member.full_name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove that photo.')
    }
  }

  return (
    <div className="card space-y-3 border-cyrixRed-200 p-4">
      <div>
        <h3 className="font-medium text-ink-900">
          Remove {member.full_name}'s photo?
        </h3>
        <p className="mt-0.5 text-sm text-ink-500">
          They will see your reason on their own profile and can upload
          another one.
        </p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <input
        className="input"
        value={reason}
        onChange={e => setReason(e.target.value)}
        placeholder="e.g. Please use a clear photo of your face, without sunglasses"
        autoFocus
      />

      <div className="flex gap-2">
        <button
          onClick={submit}
          disabled={!reason.trim() || remove.isPending}
          className="btn-danger"
        >
          {remove.isPending && <Spinner className="h-4 w-4" />}
          Remove the photo
        </button>
        <button onClick={onClose} className="btn-secondary">Cancel</button>
      </div>
    </div>
  )
}

/**
 * The bands behind a total.
 *
 * Job role is 80 of the 100 and core values are the rest — the same
 * fifteen or twenty points that most people earn most months. So a total
 * of 85 can be a strong job role, or it can be a weak one carried by the
 * part that barely moves, and the total on its own cannot tell the two
 * apart. This is the number a manager actually needs before a review
 * conversation, so it travels with the total rather than being a click
 * away.
 *
 * Whether ESMS is shown comes from the KPI, not from the score: somebody
 * who carries ESMS and has not been scored on it yet gets a dash, rather
 * than the row silently changing shape the month their first one lands.
 */
function SectionSplit({
  sub, hasEsms, align = 'end',
}: {
  sub: KpiSubmission | undefined
  hasEsms: boolean
  align?: 'start' | 'end'
}) {
  if (!sub) return null

  const final = SCORED.has(sub.status)
  const parts: Array<[string, number | null]> = [
    ['Job', final ? sub.final_job_role_score : sub.self_job_role_score],
    ...(hasEsms
      ? [['ESMS', final ? sub.final_esms_score : sub.self_esms_score] as [string, number | null]]
      : []),
    ['Core', final ? sub.final_core_score : sub.self_core_score],
  ]
  if (parts.every(([, v]) => v === null)) return null

  return (
    <p
      className={clsx('mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] leading-tight', align === 'end' ? 'justify-end' : 'justify-start')}
      title={final ? 'Final scores by band' : 'Self assessment by band'}
    >
      {parts.map(([label, v]) => (
        <span key={label} className="whitespace-nowrap">
          <span className="text-ink-400">{label}</span>{' '}
          <span className="font-semibold tabular-nums text-ink-600">
            {v === null ? '—' : v.toFixed(1)}
          </span>
        </span>
      ))}
    </p>
  )
}

/**
 * Managers flag a leaver; HR decides. Deliberately a request rather than
 * a direct action — deactivating someone removes their access and their
 * manager's ability to see the history.
 */
function RemovalForm({
  employeeId, name, onClose, onDone,
}: {
  employeeId: string
  name: string
  onClose: () => void
  onDone: () => void
}) {
  const action = useRemovalAction()
  const [reason, setReason] = useState('')
  const [lastDay, setLastDay] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setError(null)
    try {
      await action.mutateAsync({
        action: 'request',
        employeeId,
        reason,
        lastWorkingDay: lastDay || null,
      })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send that request.')
    }
  }

  return (
    <div className="card space-y-3 border-cyrixRed-200 p-4">
      <div>
        <h3 className="font-medium text-ink-900">Request removal of {name}</h3>
        <p className="mt-0.5 text-sm text-ink-500">
          This goes to HR for approval — it does not remove them immediately.
        </p>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="label text-xs">Reason</label>
          <input
            className="input"
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="e.g. Resigned, last working day 15 Aug"
            autoFocus
          />
        </div>
        <div>
          <label className="label text-xs">Last working day (optional)</label>
          <input
            type="date"
            className="input"
            value={lastDay}
            onChange={e => setLastDay(e.target.value)}
          />
        </div>
      </div>

      <div className="flex gap-2">
        <button
          onClick={submit}
          disabled={!reason.trim() || action.isPending}
          className="btn-danger"
        >
          {action.isPending && <Spinner className="h-4 w-4" />}
          Send request to HR
        </button>
        <button onClick={onClose} className="btn-secondary">Cancel</button>
      </div>
    </div>
  )
}
