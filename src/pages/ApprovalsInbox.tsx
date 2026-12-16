import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import clsx from 'clsx'
import { CheckSquare, Search, ChevronUp, ChevronDown } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useManagerInbox, currentFy, type InboxKind, type InboxRow } from '@/lib/queries'
import { monthLabel } from '@/lib/fy'
import { PageLoader, Alert, EmptyState } from '@/components/ui'

/**
 * Approvals: everything waiting for this manager, one row a person.
 *
 * Joy sir (14 Dec): tabs appeared and vanished as work arrived — Records
 * with a bin on it, Queries, Approvals — and the months to score were only
 * on My team. This one tab is always there, its red count is everything
 * waiting, and each row is one press to the thing to do. Score with more
 * than one month shows the months first (the user, 14 Dec: "on click where
 * is month list?"); submitting one opens the next.
 */

const KINDS: Array<{ key: InboxKind; pill: string; button: string }> = [
  { key: 'score', pill: 'To score', button: 'Score' },
  { key: 'kpi', pill: 'KPI to approve', button: 'Approve' },
  { key: 'request', pill: 'Requests', button: 'Review' },
  { key: 'question', pill: 'Questions', button: 'Answer' },
]
const KIND_ORDER: Record<InboxKind, number> = { score: 0, kpi: 1, request: 2, question: 3 }
/** Each kind its own button colour (the user, 14 Dec); see .btn-kind-* in index.css. */
const KIND_BUTTON: Record<InboxKind, string> = {
  score: 'btn-kind-score', kpi: 'btn-kind-kpi', request: 'btn-kind-request', question: 'btn-kind-question',
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** What the row waits for, in a few words. */
function waitingFor(r: InboxRow): string {
  const n = r.items.length
  switch (r.kind) {
    case 'score': return 'To score'
    case 'kpi': return 'KPI to approve'
    case 'question': return n === 1 ? 'Question on a score' : `${n} questions`
    case 'request': {
      if (n > 1) return `${n} requests`
      const w = r.items[0].what
      return w === 'reopen' ? 'Asks to open a month' : w === 'revision' ? 'Asks to change the KPI' : 'Asks to delete a month'
    }
  }
}

function monthsIn(r: InboxRow): string[] {
  return [...new Set(r.items.map(i => i.month).filter((m): m is string => !!m))].sort()
}

/** One month, or the first and the last with how many. */
function monthsOf(r: InboxRow): string {
  const ms = monthsIn(r)
  if (ms.length === 0) return '—'
  if (ms.length === 1) return monthLabel(ms[0])
  const first = ms[0]
  const last = ms[ms.length - 1]
  const short = (m: string) => MONTHS[Number(m.slice(5, 7)) - 1]
  return first.slice(0, 4) === last.slice(0, 4)
    ? `${short(first)} – ${short(last)} · ${ms.length}`
    : `${monthLabel(first)} – ${monthLabel(last)} · ${ms.length}`
}

/** When the row started waiting: its oldest item. */
const sinceOf = (r: InboxRow) => r.items.reduce((m, i) => (i.since < m ? i.since : m), r.items[0].since)

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const otherYear = d.getFullYear() !== new Date().getFullYear()
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(otherYear ? { year: 'numeric' } : {}) })
}

function buttonLabel(r: InboxRow): string {
  if (r.kind === 'score') return r.items.length > 1 ? `Score ${r.items.length}` : 'Score'
  return KINDS.find(k => k.key === r.kind)!.button
}

/** The months to open after month k: the later ones, then any earlier. Each submit opens the next. */
const queueAfter = (r: InboxRow, k: number) => [...r.items.slice(k + 1), ...r.items.slice(0, k)].map(i => i.id)

/** Where one press goes. Score with several months opens the month list instead (see open()). */
function targetOf(r: InboxRow): { to: string; state?: unknown } {
  switch (r.kind) {
    case 'score':
      return { to: `/score/${r.items[0].id}`, state: { from: 'approvals', queue: queueAfter(r, 0) } }
    case 'kpi':
      return { to: '/approvals/kpi', state: { open: r.items[0].id } }
    case 'request':
      return { to: '/approvals/requests' }
    case 'question':
      return { to: '/approvals/questions' }
  }
}

type SortKey = 'person' | 'kind' | 'months' | 'since'

export default function ApprovalsInbox() {
  const { employee } = useAuth()
  const navigate = useNavigate()
  const { data, isLoading, error } = useManagerInbox(employee?.id, currentFy())
  const arrived = (useLocation().state as { notice?: string } | null)?.notice
  const [notice] = useState<string | null>(arrived ?? null)
  const [kind, setKind] = useState<'all' | InboxKind>('all')
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'since', dir: 1 })
  /** Whose months are being chosen from. */
  const [pick, setPick] = useState<InboxRow | null>(null)
  const open = (r: InboxRow) => {
    if (r.kind === 'score' && r.items.length > 1) { setPick(r); return }
    const t = targetOf(r)
    navigate(t.to, { state: t.state })
  }

  const rows = useMemo(() => data?.rows ?? [], [data])
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = rows.filter(r =>
      (kind === 'all' || r.kind === kind) &&
      (!needle || r.person.full_name.toLowerCase().includes(needle) || r.person.ecode.toLowerCase().includes(needle)))
    const key = (r: InboxRow): string | number => {
      switch (sort.key) {
        case 'person': return r.person.full_name.toLowerCase()
        case 'kind': return KIND_ORDER[r.kind]
        case 'months': return monthsIn(r)[0] ?? ''
        case 'since': return sinceOf(r)
      }
    }
    return [...list].sort((a, b) => {
      const x = key(a)
      const y = key(b)
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir
    })
  }, [rows, kind, q, sort])

  if (isLoading) return <PageLoader />
  if (error) return <Alert kind="error">{(error as Error).message}</Alert>

  const counts = data?.counts ?? { score: 0, kpi: 0, request: 0, question: 0 }
  const total = data?.total ?? 0
  const people = new Set(rows.map(r => r.person.id)).size
  const kindsPresent = KINDS.filter(k => counts[k.key] > 0)

  const header = (
    <div>
      <h1 className="text-xl font-semibold text-ink-900">Approvals</h1>
      {total > 0 && (
        <p className="mt-0.5 text-sm text-ink-500">
          {total} waiting · {people} {people === 1 ? 'person' : 'people'}
        </p>
      )}
    </div>
  )

  if (rows.length === 0) {
    return (
      <div className="space-y-4">
        {header}
        {notice && <Alert kind="success">{notice}</Alert>}
        <EmptyState icon={CheckSquare} title="Nothing waiting" />
      </div>
    )
  }

  const sortBy = (key: SortKey) =>
    setSort(s => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }))
  const Th = ({ k, children, className }: { k: SortKey; children: string; className?: string }) => (
    <th className={clsx('px-4 py-2.5 font-medium', className)} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 hover:text-ink-900">
        {children}
        {sort.key === k && (sort.dir === 1 ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />)}
      </button>
    </th>
  )

  return (
    <div className="space-y-4">
      {header}
      {notice && <Alert kind="success">{notice}</Alert>}

      {(kindsPresent.length > 1 || rows.length > 6) && (
        <div className="flex flex-wrap items-center gap-2">
          {kindsPresent.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {[{ key: 'all' as const, pill: 'All', n: total }, ...kindsPresent.map(k => ({ key: k.key, pill: k.pill, n: counts[k.key] }))].map(p => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setKind(p.key)}
                  aria-pressed={kind === p.key}
                  className={clsx('badge cursor-pointer transition-colors',
                    kind === p.key ? 'bg-ink-900 text-onInk' : 'bg-ink-100 text-ink-600 hover:bg-ink-200')}
                >
                  {p.pill}
                  <span className="ml-1.5 tabular-nums opacity-70">{p.n}</span>
                </button>
              ))}
            </div>
          )}
          {rows.length > 6 && (
            <label className="relative ml-auto w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <input
                className="input !pl-9"
                placeholder="Name or E-code"
                value={q}
                onChange={e => setQ(e.target.value)}
              />
            </label>
          )}
        </div>
      )}

      {/* A phone: one box a row, the whole box is the press. */}
      <div className="space-y-2 sm:hidden">
        {shown.map(r => (
            <button
              type="button"
              key={`${r.person.id}:${r.kind}`}
              onClick={() => open(r)}
              className="card btn-press flex w-full items-center gap-3 p-3.5 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink-900 [overflow-wrap:anywhere]">{r.person.full_name}</p>
                <p className="mt-0.5 truncate text-xs text-ink-500">
                  <span className={clsx('font-medium', r.kind === 'score' ? 'text-amber-700' : 'text-ink-700')}>
                    {waitingFor(r)}
                  </span>
                  {/* No month on a KPI change: it is the whole year, and a dash there read as something missing. */}
                  {monthsOf(r) !== '—' && <>{' · '}{monthsOf(r)}</>}{' · '}{dayLabel(sinceOf(r))}
                </p>
              </div>
              <span className={clsx(KIND_BUTTON[r.kind], 'shrink-0 !px-3 !py-1.5 text-xs')}>{buttonLabel(r)}</span>
            </button>
        ))}
      </div>

      {/* A computer: a table that sorts by any column. */}
      <div className="card hidden overflow-hidden sm:block">
        <table className="w-full text-sm">
          <thead className="border-b border-ink-200 bg-ink-50 text-left text-xs text-ink-500">
            <tr>
              <Th k="person">Person</Th>
              <Th k="kind">Waiting</Th>
              <Th k="months">Months</Th>
              <Th k="since">Since</Th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {shown.map(r => (
                <tr
                  key={`${r.person.id}:${r.kind}`}
                  onClick={() => open(r)}
                  className="cursor-pointer transition-colors hover:bg-ink-50"
                >
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink-900">{r.person.full_name}</p>
                    <p className="text-xs text-ink-500">
                      {r.person.ecode}{r.person.designation ? ` · ${r.person.designation}` : ''}
                    </p>
                  </td>
                  <td className={clsx('px-4 py-3', r.kind === 'score' ? 'font-medium text-amber-700' : 'text-ink-700')}>
                    {waitingFor(r)}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-ink-700">{monthsOf(r)}</td>
                  <td className="px-4 py-3 tabular-nums text-ink-700">{dayLabel(sinceOf(r))}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); open(r) }}
                      className={clsx(KIND_BUTTON[r.kind], '!px-3 !py-1.5 text-xs')}
                    >
                      {buttonLabel(r)}
                    </button>
                  </td>
                </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-500">No match</p>}
      </div>
      {shown.length === 0 && <p className="py-4 text-center text-sm text-ink-500 sm:hidden">No match</p>}

      {pick && <MonthList row={pick} onClose={() => setPick(null)} />}
    </div>
  )
}

/** How long a month has waited, the way My team says it. */
function waited(at: string): string {
  const days = Math.floor((Date.now() - new Date(at).getTime()) / 86_400_000)
  if (days <= 0) return 'sent today'
  return `${days} day${days === 1 ? '' : 's'} waiting`
}

/** Score with several months: which one, oldest first. Whichever is chosen, submitting it opens the next. */
function MonthList({ row, onClose }: { row: InboxRow; onClose: () => void }) {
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
        aria-labelledby="approvals-month-title"
        className="w-full max-w-sm space-y-4 rounded-2xl border border-ink-200 bg-surface p-5 shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <h4 id="approvals-month-title" className="font-semibold text-ink-900">
          Score {row.person.full_name} · {row.items.length} months
        </h4>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {row.items.map((it, k) => (
            <Link
              key={it.id}
              to={`/score/${it.id}`}
              state={{ from: 'approvals', queue: queueAfter(row, k) }}
              className="flex items-center justify-between gap-3 rounded-xl border border-ink-200 px-4 py-3 hover:border-ink-400 hover:bg-ink-50"
            >
              <span className="font-medium text-ink-900">{it.month ? monthLabel(it.month) : '—'}</span>
              <span className="text-xs text-ink-500">{waited(it.since)}</span>
            </Link>
          ))}
        </div>
        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
        </div>
      </div>
    </div>
  )
}
