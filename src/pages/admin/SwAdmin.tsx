import { useState, useMemo, useRef, useEffect, type ReactNode } from 'react'
import clsx from 'clsx'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Search, ShieldAlert, ShieldCheck, KeyRound, Download, RotateCcw, Eraser,
  LayoutGrid, Timer, QrCode, Activity, Upload, X, Check, LifeBuoy, BarChart3, PieChart, Wrench, Stethoscope, Headset,
  Image as ImageIcon, Gauge, Navigation, BellRing, Newspaper, ChevronDown, Building2,
} from 'lucide-react'
import SendNotification from './SendNotification'
import DigestAdmin from './DigestAdmin'
import AdminsTab from './AdminsTab'
import PlatformAdmin from './PlatformAdmin'
import ModuleSummary from './ModuleSummary'
import CalAdmin from './CalAdmin'
import { SortHeader } from '@/components/ui'
import { ReviveLabAccess } from '@/pages/admin/ReviveLabAccess'
import CyraAccess from '@/pages/admin/CyraAccess'
import ExpertLinkAccess from '@/pages/admin/ExpertLinkAccess'
import { DigestHistory } from '@/pages/admin/DigestAdmin'
import { PulseAccess } from '@/pages/admin/PulseAccess'
import { TravelAdmin } from '@/pages/admin/TravelAdmin'
import { useNewFeedbackCount } from '@/pages/admin/TravelFeedback'
import { WorkplaceAdmin } from '@/pages/admin/WorkplaceAdmin'
import MissingLogins from '@/components/MissingLogins'
import { supabase, friendlyError } from '@/lib/supabase'
import { exportOrgStatus, exportSheets } from '@/lib/export'
import { readSheet, pick, downloadTemplate } from '@/lib/sheet'
import { describeModuleChange, moduleTemplateRows, readModuleRow, type ModuleChange } from '@/lib/moduleSheet'
import { SPARE_ROLES, ADMIN_HINT, normaliseRole, saysAdmin, type SpareRole } from '@/lib/spareRoles'
import SpareFields from './SpareFields'
import SupportDeskQueue from '@/components/SupportDeskQueue'
import SpareWarehouses from './SpareWarehouses'
import {
  useAppModules, useModuleGrants, useSetModuleAccess, useOpenTicketCount, useAccountTypes,
} from '@/lib/queries'
import { PageLoader, Alert, StatTile, Spinner } from '@/components/ui'
import EditEmployee from '@/components/EditEmployee'
import { useAuth } from '@/contexts/AuthContext'
import KpiTiming from './KpiTiming'
import BulkKpi from './BulkKpi'
import KpiReport from './KpiReport'
import KpiEdit from './KpiEdit'

interface LoginStatusRow {
  employee_id: string
  /** Official email (0206), shown to IT Admin. */
  work_email?: string | null
  /** When they were first added (0207); an upload updates, never re-adds. */
  added_at?: string | null
  ecode: string
  full_name: string
  designation: string | null
  department: string | null
  /* The contract someone works on -- RJBEMP, KLBEMP, TCQAS, Care 360.
     Added to v_login_status by 0111, because department is 959 SERVICE
     out of 1,181 and answers almost nothing on its own. */
  function_name: string | null
  is_active: boolean
  manager_ecode: string | null
  manager_name: string | null
  login_email: string | null
  has_login: boolean
  on_issued_default: boolean
  login_created_at: string | null
  last_sign_in_at: string | null
  password_changed_at: string | null
  login_state: string
  /* This financial year's KPI, in the assignment's own words: 'active' is
     approved, and 'not_set_up' means there is no assignment for the year.
     Added to v_login_status by 0115. */
  kpi_status: string | null
  /* Months this financial year the manager has scored. Added to
     v_login_status by 0137, counted the same way HR's own screens count
     them, so "has anybody actually been assessed" can be asked of the
     rows this report already loads. */
  months_scored: number
}

const STATE_STYLE: Record<string, string> = {
  'No login issued': 'bg-cyrixRed-100 text-cyrixRed-800',
  'Never signed in': 'bg-ink-100 text-ink-600',
  'Using the issued default': 'bg-amber-100 text-amber-800',
  'Set their own password': 'bg-emerald-100 text-emerald-800',
}

function LoginsTab() {
  const qc = useQueryClient()
  // IT_ADMIN (0151): this list, and an official email, nothing else.
  const { isSwAdmin } = useAuth()
  const itOnly = !isSwAdmin
  /*
    Who signs in on a second device without a code (0150; the user, 8 Oct:
    "for some id for testing im sharing so that i can disable it, only for
    sw_admin can change it"). Everybody is checked unless unticked here.
  */
  const { data: deviceOff } = useQuery({
    queryKey: ['device_check_off'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('device_check_off_ids')
      if (error) throw new Error(error.message)
      return new Set((data as string[] | null) ?? [])
    },
  })
  const setDeviceCheck = useMutation({
    mutationFn: async (a: { id: string; on: boolean }) => {
      const { error } = await supabase.rpc('set_device_check', { p_employee_id: a.id, p_on: a.on })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['device_check_off'] }),
  })
  // Everyone at once (0192; the user, 14 Oct).
  const setDeviceCheckAll = useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.rpc('set_device_check_all', { p_on: on })
      if (error) throw new Error(error.message)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['device_check_off'] }),
  })
  // Installed app and notifications, per person (0197; the user, 15 Oct).
  const { data: appStatus } = useQuery({
    queryKey: ['app_status_ids'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('app_status_ids')
      if (error) throw new Error(error.message)
      const d = (data ?? {}) as { push?: string[] }
      return { push: new Set(d.push ?? []) }
    },
  })
  const { data: modules } = useAppModules()
  // "KPI, Spare Mapping, BEMMP Dashboard, Pulse, Revive Lab" — whatever the modules are now.
  const moduleNames = (modules ?? []).map(m => m.name).join(', ') || 'KPI, Spare Mapping, BEMMP Dashboard, Pulse, Revive Lab'
  const { data: grants } = useModuleGrants(true)
  const setModule = useSetModuleAccess()
  // Whose modules are being chosen in the pop-up (the user, 15 Oct: the chips made every row tall).
  const [moduleFor, setModuleFor] = useState<{ id: string; name: string } | null>(null)
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState('all')
  const [sort, setSort] = useState<{ key: string; asc: boolean } | null>(null)
  const Th = ({ k, label, right }: { k: string; label: string; right?: boolean }) => (
    <th className={clsx('px-4 py-2.5', right && 'text-right')}>
      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-ink-900"
        onClick={() => setSort(s => (s?.key === k ? { key: k, asc: !s.asc } : { key: k, asc: true }))}>
        {label}<span className="text-[10px]">{sort?.key === k ? (sort.asc ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  )
  // Employees by default; test and admin logins on request (0203; the user, 15 Oct).
  const [kind, setKind] = useState<'employee' | 'test' | 'admin' | 'all'>('employee')
  const { data: typeOf } = useAccountTypes()
  // A director is an employee in this filter (0306).
  const kindOk = (id: string) => { const t = typeOf ? typeOf(id) : 'employee'; return kind === 'all' || (t === 'director' ? 'employee' : t) === kind }
  const setType = useMutation({
    mutationFn: async (a: { id: string; type: string }) => {
      const { error } = await supabase.rpc('set_account_type', { p_employee_id: a.id, p_type: a.type })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['non_employee_ids'] }),
  })
  // The same option as HR Employees, off by default for the same reason:
  // the list is the people here now, and 51 of the 55 who are not were
  // switched off by one payroll upload.
  const [includeInactive, setIncludeInactive] = useState(false)
  /** Whose record is open for correcting, by employee code. */
  const [picked, setPicked] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<LoginStatusRow | null>(null)
  const [wiping, setWiping] = useState<LoginStatusRow | null>(null)
  const [typedCode, setTypedCode] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['login_status'],
    queryFn: async () => {
      // PostgREST caps a response at 1,000 rows. With 1,100+ accounts that
      // silently truncates, so page through explicitly — ordered, because
      // two unordered range queries can return the same row twice and miss
      // another entirely.
      const all: LoginStatusRow[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .rpc('login_status').order('ecode').range(from, from + 999)
        if (error) throw new Error(friendlyError(error))
        const page = (data ?? []) as LoginStatusRow[]
        all.push(...page)
        if (page.length < 1000) break
      }
      return all
    },
  })

  const filtered = useMemo(() => {
    if (!data) return []
    const q = search.trim().toLowerCase()
    /** Matched on their own record rather than on their manager's name. */
    const isSelf = (r: LoginStatusRow) =>
      r.ecode.toLowerCase().includes(q) ||
      r.full_name.toLowerCase().includes(q) ||
      (r.login_email ?? '').toLowerCase().includes(q) ||
      // Function and designation too (the user, 20 Nov: "aurum" found nobody).
      (r.function_name ?? '').toLowerCase().includes(q) ||
      (r.designation ?? '').toLowerCase().includes(q)
    const rows = data.filter(r => {
      if (!kindOk(r.employee_id)) return false
      if (!includeInactive && !r.is_active) return false
      if (stateFilter !== 'all' && r.login_state !== stateFilter) return false
      if (!q) return true
      return isSelf(r) || (r.manager_name ?? '').toLowerCase().includes(q)
    })
    /*
      The person searched for, then their team.

      A manager's name is searchable, which is what puts a whole team on
      screen at once — and left the manager themselves wherever their code
      happened to fall, which for a big team is past the 200 rows this
      list stops at. Somebody typing a name is asking about that person
      first.

      Sorted rather than filtered, because both kinds of match are wanted,
      and the sort is stable: inside each group the ecode order the query
      returned is untouched.
    */
    const ordered = q ? [...rows].sort((a, b) => Number(isSelf(b)) - Number(isSelf(a))) : rows
    if (!sort) return ordered
    // A column heading clicked (the user, 15 Oct): that order instead, blanks last.
    const val = (r: LoginStatusRow): string => {
      switch (sort.key) {
        case 'name': return r.full_name.toLowerCase()
        case 'email': return (r.work_email ?? '').toLowerCase()
        case 'manager': return (r.manager_name ?? '').toLowerCase()
        case 'role': return typeOf ? typeOf(r.employee_id) : 'employee'
        case 'modules': return String((modules ?? []).filter(m => grants?.has(`${r.employee_id}:${m.code}`)).length).padStart(3, '0')
        case 'added': return r.added_at ?? ''
        case 'signin': return r.last_sign_in_at ?? ''
        default: return r.password_changed_at ?? ''
      }
    }
    return [...ordered].sort((a, b) => {
      const x = val(a), y = val(b)
      if (!x && y) return 1
      if (x && !y) return -1
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.asc ? 1 : -1)
    })
  }, [data, search, stateFilter, includeInactive, kind, typeOf, sort, modules, grants])

  // The tiles count what the list is showing: the people here now, or
  // everybody once "Include inactive" is ticked.
  const inScope = useMemo(
    () => (data ?? []).filter(r => (includeInactive || r.is_active) && kindOk(r.employee_id)),
    [data, includeInactive, kind, typeOf],
  )
  const counts = useMemo(() => {
    const c: Record<string, number> = {}
    for (const r of inScope) c[r.login_state] = (c[r.login_state] ?? 0) + 1
    return c
  }, [inScope])

  /**
   * Puts an account back to ecode-as-password. The hash is written inside
   * the database by a definer function that checks the caller's role, so
   * the service key stays out of the browser — the reason this used to be
   * command line only.
   */
  const reset = useMutation({
    mutationFn: async (row: LoginStatusRow) => {
      const { error } = await supabase.rpc('admin_reset_password', {
        p_employee_id: row.employee_id,
      })
      if (error) throw new Error(friendlyError(error))
      return row
    },
    onSuccess: row => {
      setConfirming(null)
      setNotice(
        `${row.full_name} (${row.ecode}) can now sign in with ${row.ecode.toUpperCase()} as their password.`,
      )
      qc.invalidateQueries({ queryKey: ['login_status'] })
    },
    onError: err => {
      setConfirming(null)
      setResetError(err instanceof Error ? err.message : 'Could not reset that password.')
    },
  })

  /**
   * Puts one person back to having no KPI at all, for starting a test
   * over. Testing-phase only, and the server enforces that rather than
   * trusting this screen — erasing a year in one click is exactly what
   * the manager-then-HR deletion flow exists to prevent, so the two
   * cannot both be available once the data is real.
   */
  const wipe = useMutation({
    mutationFn: async (args: { row: LoginStatusRow; code: string }) => {
      const { data, error } = await supabase.rpc('sw_reset_employee_data', {
        p_employee_id: args.row.employee_id,
        p_confirm_ecode: args.code,
      })
      if (error) throw new Error(friendlyError(error))
      return data as {
        ecode: string; full_name: string
        submissions_removed: number; assignments_removed: number
      }
    },
    onSuccess: r => {
      setWiping(null)
      setTypedCode('')
      setNotice(
        `Cleared ${r.full_name} (${r.ecode}) — ${r.assignments_removed} KPI and ` +
        `${r.submissions_removed} month${r.submissions_removed === 1 ? '' : 's'} removed. ` +
        `Their login is untouched and they can set up a KPI again from scratch.`,
      )
      qc.invalidateQueries()
    },
    onError: err => {
      setResetError(err instanceof Error ? err.message : 'Could not clear that data.')
    },
  })

  if (isLoading) return <PageLoader label="Loading login records…" />
  if (error) return <Alert kind="error">{(error as Error).message}</Alert>

  // Day, month, year and the time with AM/PM (the user, 15 Oct).
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/(am|pm)/i, m => m.toUpperCase()) : '—')

  return (
    <div className="space-y-5">
      {/* The same dialog HR uses, so a correction made here and one made
          there are the same correction. Deleting a record stays HR's:
          the dialog only offers it to them. */}
      {picked && (
        <EditEmployee
          ecode={picked}
          emailOnly={itOnly}
          onClose={() => setPicked(null)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ['login_status'] })
            setNotice('Record updated.')
          }}
        />
      )}

      {/* Everybody who cannot sign in yet, with the one button that lets them all in (0143). */}
      {!itOnly && <MissingLogins />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {/* h2, not h1: the tab shell above owns the page heading now. */}
          <h2 className="text-lg font-semibold text-ink-900">Login administration</h2>
          <p className="mt-0.5 text-sm text-ink-500">
            {filtered.length} of {data?.length ?? 0} accounts
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {!importing && !itOnly && (
            <button onClick={() => setImporting(true)} className="btn-secondary">
              <Upload className="h-4 w-4" /> Bulk assign modules
            </button>
          )}
          <button
            onClick={() => exportOrgStatus(
              filtered.map(r => ({
                Ecode: r.ecode, Name: r.full_name,
                Designation: r.designation ?? '', Department: r.department ?? '',
                // The contract — KLBEMP, RJBEMP, Care 360 — to filter by (the user, 22 Oct).
                Function: r.function_name ?? '',
                Manager: r.manager_name ?? '', 'Login email': r.login_email ?? '',
                'Login state': r.login_state, Active: r.is_active ? 'Yes' : 'No',
                'Added': r.added_at ?? '',
                'Last signed in': r.last_sign_in_at ?? '',
                'Password changed': r.password_changed_at ?? '',
                // A column a module, Yes where the person has it (the user, 22 Oct: "need to know for each
                // emp what all modules assigned"). Not in IT Admin's view, which shows no modules.
                ...(itOnly ? {} : Object.fromEntries((modules ?? []).map(m => [m.name, grants?.has(`${r.employee_id}:${m.code}`) ? 'Yes' : '']))),
              })),
              'Cyrix-login-status.xlsx', 'Login status',
            )}
            className="btn-secondary"
          >
            <Download className="h-4 w-4" /> Export
          </button>
        </div>
      </div>

      {importing && (
        <BulkAssign<ModuleChange>
          title="Assign modules from a sheet"
          help={
            <>
              One row a person: the employee code, then under each module — {moduleNames} —{' '}
              <strong>Yes</strong> to give it, <strong>No</strong> to take it away, or leave it{' '}
              <strong>blank</strong> to keep it as it is. So a row with only Revive Lab marked Yes
              gives Revive Lab and changes nothing else. An older sheet with them all in one Modules
              column still works, as the whole list: names or codes, separated by commas, or <em>all</em>.
            </>
          }
          templateName="Cyrix-module-access-template.xlsx"
          // Every module a column of its own — all five, where the old
          // template showed three codes and left the rest to be guessed
          // (the user, 23 Sep: "these all modules cannot be done").
          templateHeaders={['Employee Code', ...(modules ?? []).map(m => m.name)]}
          templateExamples={moduleTemplateRows(modules ?? [])}
          parseRow={row => readModuleRow(row, modules ?? [])}
          describe={change => describeModuleChange(change, modules ?? [])}
          apply={async assignments => {
            const byEcode = new Map((data ?? []).map(r => [r.ecode.toUpperCase(), r]))
            const missing: string[] = []
            let changed = 0
            for (const a of assignments) {
              const person = byEcode.get(a.ecode.toUpperCase())
              if (!person) { missing.push(a.ecode); continue }
              for (const m of modules ?? []) {
                // Blank in the sheet: neither given nor taken — left as it is.
                if (!a.value.give.includes(m.code) && !a.value.take.includes(m.code)) continue
                const has = grants?.has(`${person.employee_id}:${m.code}`) ?? false
                const should = a.value.give.includes(m.code)
                // Only the differences are written. A sheet that repeats
                // what is already true should cost nothing and should not
                // fill the audit with grants nobody made.
                if (has === should) continue
                await setModule.mutateAsync({
                  employeeId: person.employee_id, module: m.code, granted: should,
                })
                changed++
              }
            }
            await qc.invalidateQueries({ queryKey: ['module_grants'] })
            return { changed, missing }
          }}
          onClose={() => setImporting(false)}
        />
      )}

      {/* The two notes and the password-code sender are gone, on a computer too (the user, 14 Nov: "remove this much from desktop also"); mail goes through Microsoft 365, the sender address stays on the server. */}

      {notice && <Alert kind="success">{notice}</Alert>}
      {resetError && <Alert kind="error">{resetError}</Alert>}

      {moduleFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={e => { if (e.target === e.currentTarget) setModuleFor(null) }}>
          <div className="card w-full max-w-sm p-4" role="dialog" aria-modal="true" aria-label={`Modules for ${moduleFor.name}`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="font-medium text-ink-900">Modules · {moduleFor.name}</p>
              <button type="button" className="btn-icon" onClick={() => setModuleFor(null)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-1">
              {(modules ?? []).map(m => {
                const on = grants?.has(`${moduleFor.id}:${m.code}`) ?? false
                return (
                  <label key={m.code} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-ink-800 hover:bg-ink-100">
                    <input type="checkbox" className="h-4 w-4 rounded border-ink-300" checked={on} disabled={setModule.isPending}
                      onChange={() => setModule.mutate({ employeeId: moduleFor.id, module: m.code, granted: !on })} />
                    {m.name}
                  </label>
                )
              })}
            </div>
            <div className="mt-3 flex justify-end">
              <button type="button" className="btn-primary" onClick={() => setModuleFor(null)}>Done</button>
            </div>
          </div>
        </div>
      )}

      {confirming && (
        <div className="card space-y-3 border-cyrixRed-200 p-4">
          <div>
            <p className="font-medium text-ink-900">
              Reset {confirming.full_name} back to their employee code?
            </p>
            <p className="mt-0.5 text-sm text-ink-500">
              Their password becomes{' '}
              <code className="rounded bg-ink-100 px-1.5 py-0.5 text-xs font-semibold">
                {confirming.ecode.toUpperCase()}
              </code>
              . Whatever they had set is overwritten and cannot be recovered.
              They are not notified.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => reset.mutate(confirming)}
              disabled={reset.isPending}
              className="btn-danger"
            >
              {reset.isPending && <Spinner className="h-4 w-4" />}
              Reset to {confirming.ecode.toUpperCase()}
            </button>
            <button onClick={() => setConfirming(null)} className="btn-secondary">
              Cancel
            </button>
          </div>
        </div>
      )}

      {wiping && (
        <div className="card space-y-3 border-cyrixRed-300 p-4">
          <div>
            <p className="font-medium text-ink-900">
              Clear all KPI data for {wiping.full_name}?
            </p>
            <p className="mt-0.5 text-sm text-ink-500">
              Deletes their KPI for every year and every month they have
              submitted or been scored on. The figures are written to the audit
              log first, but the records themselves cannot be recovered. Their
              login and employee record are untouched, so they can set up a KPI
              again from scratch.
            </p>
          </div>

          <div className="max-w-xs">
            <label className="label text-xs">
              Type {wiping.ecode.toUpperCase()} to confirm
            </label>
            <input
              className="input font-mono"
              value={typedCode}
              onChange={e => setTypedCode(e.target.value.toUpperCase())}
              placeholder={wiping.ecode.toUpperCase()}
              autoFocus
              autoComplete="off"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => wipe.mutate({ row: wiping, code: typedCode })}
              disabled={
                typedCode.trim().toUpperCase() !== wiping.ecode.toUpperCase() ||
                wipe.isPending
              }
              className="btn-danger"
            >
              {wipe.isPending && <Spinner className="h-4 w-4" />}
              Clear everything for {wiping.ecode.toUpperCase()}
            </button>
            <button
              onClick={() => { setWiping(null); setTypedCode('') }}
              className="btn-secondary"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 grid-pairs sm:grid-cols-4">
        <StatTile label="Total accounts" value={inScope.length} />
        <StatTile
          label="On issued default"
          value={counts['Using the issued default'] ?? 0}
          sub="password is their ecode"
        />
        <StatTile
          label="No login issued"
          value={counts['No login issued'] ?? 0}
        />
        <StatTile
          label="Notifications on"
          value={appStatus?.push.size ?? 0}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-300" />
          <input
            className="input pl-9"
            placeholder="Search by code, name, email or manager"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select className="input w-auto" value={kind} onChange={e => setKind(e.target.value as typeof kind)} aria-label="Account type">
          <option value="employee">Employees</option>
          <option value="test">Test IDs</option>
          <option value="admin">Admin IDs</option>
          <option value="all">All accounts</option>
        </select>
        <select
          className="input w-auto"
          value={stateFilter}
          onChange={e => setStateFilter(e.target.value)}
        >
          <option value="all">All login states</option>
          {Object.keys(STATE_STYLE).map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-ink-300"
            checked={includeInactive}
            onChange={e => setIncludeInactive(e.target.checked)}
          />
          Include inactive
        </label>
        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-700">Device check for all</span>
          <button type="button" className="btn-secondary" disabled={setDeviceCheckAll.isPending}
            onClick={() => { if (confirm('Switch the device check ON for everyone?')) setDeviceCheckAll.mutate(true) }}>On</button>
          <button type="button" className="btn-secondary" disabled={setDeviceCheckAll.isPending}
            onClick={() => { if (confirm('Switch the device check OFF for everyone?')) setDeviceCheckAll.mutate(false) }}>Off</button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-200 bg-ink-50 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
                <Th k="name" label="Employee" />
                {itOnly && <Th k="email" label="Official email" />}
                <Th k="manager" label="Manager" />
                <Th k="role" label="Role" />
                {/* Which tiles this person is offered on app.cyrix.in.
                    Everybody starts with KPI because everybody is
                    appraised; the rest are handed out here. */}
                {!itOnly && <Th k="modules" label="Modules" />}
                <Th k="added" label="Added" />
                <Th k="signin" label="Last sign-in" />
                <Th k="password" label="Password changed" />
                {!itOnly && <th className="px-4 py-2.5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {filtered.slice(0, 200).map(r => (
                <tr key={r.employee_id} className="hover:bg-ink-50">
                  {/* The name opens the record, the same click as HR's
                      Employees screen. A wrong name, a wrong manager or a
                      wrong email was something SW admin could see here and
                      had to ask HR to correct. */}
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setPicked(r.ecode)}
                      className="text-left"
                    >
                      <p className="font-medium text-ink-900 hover:underline">
                        {r.full_name}
                        {!r.is_active && (
                          <span className="ml-2 badge bg-ink-100 text-ink-500">Inactive</span>
                        )}
                      </p>
                      <p className="text-xs text-ink-500">
                        {r.ecode}{r.designation && ` · ${r.designation}`}
                      </p>
                    </button>
                  </td>
                  {itOnly && <td className="px-4 py-3 text-xs text-ink-600">{r.work_email ?? '—'}</td>}
                  <td className="px-4 py-3 text-xs text-ink-600">
                    {r.manager_name ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    {/* Employee, test or admin login (0203; the user, 15 Oct), in place of the state badge. */}
                    <select aria-label={`Role of ${r.full_name}`}
                      // Admin red, test yellow, employee green (the user, 15 Oct).
                      className={clsx('input !w-auto !py-1.5 text-xs font-semibold', ({ admin: '!border-red-300 !bg-red-100 !text-red-800', test: '!border-amber-300 !bg-amber-100 !text-amber-800', director: '!border-violet-300 !bg-violet-100 !text-violet-800', employee: '!border-emerald-300 !bg-emerald-100 !text-emerald-800' } as const)[typeOf ? typeOf(r.employee_id) : 'employee'])}
                      title={r.login_state}
                      value={typeOf ? typeOf(r.employee_id) : 'employee'}
                      disabled={!typeOf || setType.isPending || itOnly}
                      onChange={e => setType.mutate({ id: r.employee_id, type: e.target.value })}>
                      <option value="employee">Employee</option>
                      <option value="director">Director</option>
                      <option value="test">Test</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  {/* Not for IT Admin (the user, 15 Oct). */}
                  {!itOnly && <td className="px-4 py-3">
                    {(() => {
                      const held = (modules ?? []).filter(m => grants?.has(`${r.employee_id}:${m.code}`))
                      return (
                        <button type="button" disabled={itOnly}
                          onClick={() => setModuleFor({ id: r.employee_id, name: r.full_name })}
                          title={held.map(m => m.name).join(', ') || 'No modules'}
                          className="flex w-44 items-center gap-2 rounded-lg border border-ink-200 px-2.5 py-1.5 text-left text-xs text-ink-700 hover:border-ink-400 disabled:opacity-50">
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-semibold text-ink-900">{held.length}</span> · {held.map(m => m.name).join(', ') || 'None'}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                        </button>
                      )
                    })()}
                  </td>}
                  <td className="px-4 py-3 text-xs text-ink-500">{fmt(r.added_at ?? null)}</td>
                  <td className="px-4 py-3 text-xs text-ink-500">{fmt(r.last_sign_in_at)}</td>
                  <td className="px-4 py-3 text-xs text-ink-500">{fmt(r.password_changed_at)}</td>
                  {!itOnly && (
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      {r.has_login && appStatus && (
                        <span className="flex items-center gap-1 self-center pr-1">
                          <span className={clsx('badge whitespace-nowrap', appStatus.push.has(r.employee_id) ? 'bg-amber-100 text-amber-800' : 'bg-ink-100 text-ink-400')}
                            title={appStatus.push.has(r.employee_id) ? 'Notifications on, on at least one device' : 'Notifications not turned on'}>
                            <BellRing className="h-3 w-3" /> {appStatus.push.has(r.employee_id) ? 'On' : 'Off'}
                          </span>
                        </span>
                      )}
                      {r.has_login && (
                        <label
                          className="inline-flex cursor-pointer items-center gap-1.5 self-center whitespace-nowrap pr-1 text-xs text-ink-600"
                          title="Ask for a code when this login is already signed in on another device"
                        >
                          <input
                            type="checkbox"
                            checked={!deviceOff?.has(r.employee_id)}
                            disabled={setDeviceCheck.isPending || !deviceOff}
                            onChange={e => setDeviceCheck.mutate({ id: r.employee_id, on: e.target.checked })}
                          />
                          Device check
                        </label>
                      )}
                      {r.has_login ? (
                        <button
                          onClick={() => {
                            setNotice(null); setResetError(null)
                            setWiping(null); setConfirming(r)
                          }}
                          className="btn-secondary !px-2.5 !py-1.5 text-xs"
                          title={`Reset ${r.ecode} back to their employee code`}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reset
                        </button>
                      ) : (
                        <span className="self-center text-xs text-ink-300">No login</span>
                      )}
                      <button
                        onClick={() => {
                          setNotice(null); setResetError(null)
                          setConfirming(null); setTypedCode(''); setWiping(r)
                        }}
                        className="btn-secondary !px-2.5 !py-1.5 text-xs !text-cyrixRed-700"
                        title={`Clear all KPI data for ${r.ecode}`}
                      >
                        <Eraser className="h-3.5 w-3.5" /> Clear KPI
                      </button>
                    </div>
                  </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length > 200 && (
          <p className="border-t border-ink-100 px-4 py-3 text-xs text-ink-500">
            Showing the first 200. Narrow the search, or export for the full list.
          </p>
        )}
      </div>

      <p className="hidden items-center gap-1.5 text-xs text-ink-400 sm:flex">
        <KeyRound className="h-3.5 w-3.5" />
        Every reset and clear is written to the audit log against your account.
        Clearing KPI data works only while the system is in testing — after
        that, removing a record goes through the reporting manager and HR.
      </p>
    </div>
  )
}


/* ---------------------------------------------------------------------
 * Spare Mapping
 *
 * Spare's roster lives in this database now, so who administers Spare is
 * answerable from here rather than from inside Spare's own admin screens.
 * Only the role is editable: name and employee code come from the HR
 * record and the database refuses to change them from this side, which is
 * what makes the employee list the master rather than one copy of three.
 * ------------------------------------------------------------------- */
interface SpareProfile {
  id: string
  ecode: string
  full_name: string
  role: SpareRole
  /** Administering is something people also do — see migration 0069. */
  is_spare_admin: boolean
  active: boolean
}

// SPARE_ROLES and normaliseRole live in lib/spareRoles: the aliases are
// the part that can be wrong without anybody noticing, so they are tested.

/**
 * One employee code per row, and whatever that sheet is assigning.
 *
 * Shared because the two uploads differ only in what the second column
 * means: a role for Spare, a list of modules for Logins. Everything
 * around it — reading the file, matching codes to people, saying what
 * will happen before it happens, and reporting what did — is the same
 * problem, and solving it twice is how two importers end up disagreeing
 * about whether a blank cell clears a value.
 *
 * Nothing is written until the preview has been read. An upload that
 * applies itself the moment a file is chosen gives nobody the chance to
 * notice they picked last month's sheet.
 */
export function BulkAssign<T>({
  title,
  help,
  templateName,
  templateHeaders,
  templateExamples,
  parseRow,
  describe,
  apply,
  onClose,
}: {
  title: string
  help: ReactNode
  templateName: string
  templateHeaders: string[]
  templateExamples: Array<Record<string, string>>
  /** One sheet row to one intent, or a reason it cannot be used. */
  parseRow: (row: Record<string, unknown>) => { ecode: string; value: T } | { ecode: string; problem: string }
  /** How the intent reads in the preview. */
  describe: (value: T) => string
  /** Returns what changed and what was left alone. */
  apply: (rows: Array<{ ecode: string; value: T }>) => Promise<{ changed: number; missing: string[] }>
  onClose: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [rows, setRows] = useState<Array<{ ecode: string; value: T }> | null>(null)
  const [rejected, setRejected] = useState<Array<{ ecode: string; problem: string }>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ changed: number; missing: string[] } | null>(null)

  const read = async (file: File) => {
    setError(null); setResult(null); setRows(null); setRejected([])
    try {
      const raw = await readSheet(file)
      const good: Array<{ ecode: string; value: T }> = []
      const bad: Array<{ ecode: string; problem: string }> = []
      for (const r of raw) {
        const parsed = parseRow(r)
        if (!parsed.ecode) continue
        if ('problem' in parsed) bad.push(parsed)
        else good.push(parsed)
      }
      if (good.length === 0 && bad.length === 0) {
        setError('No rows had an employee code in them. Check the column headers, or start from the template.')
        return
      }
      setRows(good)
      setRejected(bad)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    }
  }

  const save = async () => {
    if (!rows?.length) return
    setBusy(true); setError(null)
    try {
      setResult(await apply(rows))
      setRows(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not apply that sheet.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-ink-900">{title}</h3>
          <div className="mt-1 text-sm text-ink-500">{help}</div>
        </div>
        <button onClick={onClose} className="btn-icon shrink-0" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => downloadTemplate(templateName, templateHeaders, templateExamples)}
          className="btn-secondary"
        >
          <Download className="h-4 w-4" /> Download the template
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={e => { const f = e.target.files?.[0]; if (f) read(f); e.target.value = '' }}
        />
        <button onClick={() => fileRef.current?.click()} className="btn-primary">
          <Upload className="h-4 w-4" /> Choose a file
        </button>
      </div>

      {rejected.length > 0 && (
        <Alert kind="warning">
          {rejected.length} row{rejected.length === 1 ? '' : 's'} could not be read and
          will be skipped: {rejected.slice(0, 5).map(r => `${r.ecode} (${r.problem})`).join(', ')}
          {rejected.length > 5 && `, and ${rejected.length - 5} more`}.
        </Alert>
      )}

      {rows && rows.length > 0 && (
        <>
          {/* Read before it is applied. The whole point of a preview is
              that "1,148 rows" is the moment somebody realises they
              picked the wrong file. */}
          <div className="max-h-64 overflow-y-auto rounded-lg border border-ink-200">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
                <tr>
                  <th className="px-3 py-2">Employee code</th>
                  <th className="px-3 py-2">Will be set to</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {rows.map((r, i) => (
                  <tr key={`${r.ecode}-${i}`}>
                    <td className="px-3 py-1.5 font-medium text-ink-900">{r.ecode}</td>
                    <td className="px-3 py-1.5 text-ink-600">{describe(r.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button onClick={save} disabled={busy} className="btn-primary">
              {busy ? <Spinner className="h-4 w-4" /> : <Check className="h-4 w-4" />}
              Apply {rows.length} row{rows.length === 1 ? '' : 's'}
            </button>
            <span className="text-xs text-ink-500">
              Anybody not in this file is left exactly as they are.
            </span>
          </div>
        </>
      )}

      {result && (
        <Alert kind={result.missing.length ? 'warning' : 'success'}>
          {result.changed} change{result.changed === 1 ? '' : 's'} applied.
          {result.missing.length > 0 && (
            <>
              {' '}
              {result.missing.length} code{result.missing.length === 1 ? '' : 's'} matched
              nobody and {result.missing.length === 1 ? 'was' : 'were'} skipped:{' '}
              {result.missing.slice(0, 8).join(', ')}
              {result.missing.length > 8 && `, and ${result.missing.length - 8} more`}.
            </>
          )}
        </Alert>
      )}
    </div>
  )
}

/**
 * Spare's two administrative jobs, side by side.
 *
 * Who may do what, and what an engineer is asked for when tagging. They
 * are different questions with different answers, and stacking both onto
 * one scrolling page meant the fields sat below a table of 1,148 rows.
 */
/**
 * KPI setup, in two halves.
 *
 * Timing is when the year opens and closes; bulk assignment is who gets
 * what. Both are this screen's business and neither is the other, so they
 * are sub-tabs rather than one page that scrolls past the thing you did
 * not come for.
 */
function KpiTab() {
  const [view, setView] = useState<'timing' | 'bulk' | 'edit' | 'report'>('timing')

  return (
    <div className="space-y-5">
      <div className="flex gap-1 overflow-x-auto rounded-lg bg-ink-100 p-1 sm:w-fit">
        {([
          { key: 'timing' as const, label: 'Timing' },
          { key: 'bulk' as const, label: 'Bulk assign' },
          // One person's KPI, found by E-code (the user, 8 Oct).
          { key: 'edit' as const, label: 'Edit a KPI' },
          // The KPI report, as HR has it under Reports (the user, 19 Oct; 0216 lets SW Admin read every KPI).
          { key: 'report' as const, label: 'KPI report' },
        ]).map(t => (
          <button
            key={t.key}
            onClick={() => setView(t.key)}
            aria-current={view === t.key ? 'page' : undefined}
            className={clsx(
              'flex-1 whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium transition-colors sm:flex-none sm:px-4',
              view === t.key ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {view === 'timing' ? <KpiTiming /> : view === 'bulk' ? <BulkKpi /> : view === 'edit' ? <KpiEdit /> : <KpiReport />}
    </div>
  )
}

function SpareTab() {
  const [view, setView] = useState<'roles' | 'warehouses' | 'fields'>('roles')

  return (
    <div className="space-y-5">
      <div className="flex gap-1 rounded-lg bg-ink-100 p-1 sm:w-fit">
        {([
          { key: 'roles' as const, label: 'Roles' },
          // Between the two on purpose: a warehouse is the one thing the
          // tag form will not go without, so it is set up before the
          // fields that are optional by comparison.
          { key: 'warehouses' as const, label: 'Warehouses' },
          { key: 'fields' as const, label: 'Custom fields' },
        ]).map(t => (
          <button
            key={t.key}
            onClick={() => setView(t.key)}
            aria-current={view === t.key ? 'page' : undefined}
            className={clsx(
              'flex-1 whitespace-nowrap rounded-md px-2 py-2 text-sm font-medium transition-colors sm:flex-none sm:px-4',
              view === t.key ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {view === 'roles' ? <SpareRolesView /> : view === 'warehouses' ? <SpareWarehouses /> : <SpareFields />}
    </div>
  )
}

function SpareRolesView() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | SpareRole>('all')

  const { data, isLoading } = useQuery({
    queryKey: ['spare_profiles'],
    queryFn: async () => {
      // Paged for the same reason the login list is: PostgREST stops at
      // 1,000 rows and there is a profile for every employee with a login.
      const all: SpareProfile[] = []
      for (let from = 0; ; from += 1000) {
        const page = await supabase
          .from('profiles')
          .select('id, ecode, full_name, role, is_spare_admin, active')
          .order('ecode')
          .range(from, from + 999)
        if (page.error) throw page.error
        const rows = (page.data ?? []) as SpareProfile[]
        all.push(...rows)
        if (rows.length < 1000) return all
      }
    },
  })

  /** One mutation for both, because they are one row and one round trip. */
  const setAccess = useMutation({
    mutationFn: async (
      { id, ...patch }: { id: string; role?: SpareRole; is_spare_admin?: boolean },
    ) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['spare_profiles'] }),
    onError: (e) => setError(friendlyError(e)),
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    let rows = data ?? []
    // "admin" is its own filter rather than a fourth role, matching the
    // shape of the thing: it is a flag somebody also holds, so asking
    // "who are the admins" is a different question from "who are the
    // managers", and both have answers.
    if (roleFilter === 'admin') rows = rows.filter(r => r.is_spare_admin)
    else if (roleFilter !== 'all') rows = rows.filter(r => r.role === roleFilter)
    if (!q) return rows
    return rows.filter(r =>
      r.ecode.toLowerCase().includes(q) || r.full_name.toLowerCase().includes(q))
  }, [data, search, roleFilter])

  /** How many hold each, so the filter says what it will show. */
  const counts = useMemo(() => {
    const rows = data ?? []
    return {
      all: rows.length,
      admin: rows.filter(r => r.is_spare_admin).length,
      ...Object.fromEntries(
        SPARE_ROLES.map(r => [r.value, rows.filter(p => p.role === r.value).length]),
      ),
    } as Record<string, number>
  }, [data])

  if (isLoading) return <PageLoader />

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink-900">Spare Mapping roles</h2>
          <p className="mt-0.5 text-sm text-ink-500">
            {filtered.length} of {data?.length ?? 0} people
          </p>
        </div>
        {!importing && (
          <button onClick={() => setImporting(true)} className="btn-secondary shrink-0">
            <Upload className="h-4 w-4" /> Bulk assign roles
          </button>
        )}
      </div>

      {importing && (
        <BulkAssign<{ role: SpareRole; admin: boolean }>
          title="Assign roles from a sheet"
          help={
            <>
              The employee code, the role — Engineer, Project manager or
              Purchase — and whether they also administer Spare. Say that in
              an Admin column, or just add "Admin" to the role cell.
            </>
          }
          templateName="Cyrix-spare-roles-template.xlsx"
          templateHeaders={['Employee Code', 'Role', 'Admin']}
          templateExamples={[
            { 'Employee Code': 'CT655', Role: 'Engineer', Admin: '' },
            { 'Employee Code': 'CT656', Role: 'Project manager', Admin: 'Yes' },
            { 'Employee Code': 'CT661', Role: 'Purchase', Admin: '' },
          ]}
          parseRow={row => {
            const ecode = pick(row, 'employee_code', 'ecode', 'employee code', 'code', 'emp code')
            const raw = pick(row, 'role', 'spare role', 'role in spare', 'access')
            if (!raw) return { ecode, problem: 'no role' }
            const role = normaliseRole(raw)
            if (!role) return { ecode, problem: `unknown role "${raw}"` }
            // Either column says it. "Project manager, Admin" in one cell
            // is how people write it when there is no Admin column.
            const adminCell = pick(row, 'admin', 'is admin', 'spare admin', 'administrator')
            return { ecode, value: { role, admin: saysAdmin(adminCell) || saysAdmin(raw) } }
          }}
          describe={v =>
            `${SPARE_ROLES.find(r => r.value === v.role)?.label ?? v.role}${v.admin ? ' + admin' : ''}`}
          apply={async assignments => {
            // Matched on the code that is already loaded rather than a
            // query per row: this list is the whole roster and is in
            // memory, so a thousand-row sheet costs one round trip.
            const byEcode = new Map((data ?? []).map(p => [p.ecode.toUpperCase(), p]))
            const missing: string[] = []
            const updates = new Map<string, { role: SpareRole; is_spare_admin: boolean }>()
            for (const a of assignments) {
              const person = byEcode.get(a.ecode.toUpperCase())
              if (!person) { missing.push(a.ecode); continue }
              // Last row wins if a code appears twice, and a row asking
              // for what somebody already has is not a write.
              if (person.role === a.value.role && person.is_spare_admin === a.value.admin) continue
              updates.set(person.id, { role: a.value.role, is_spare_admin: a.value.admin })
            }
            for (const [id, patch] of updates) {
              const { error: e } = await supabase.from('profiles').update(patch).eq('id', id)
              if (e) throw new Error(friendlyError(e))
            }
            await qc.invalidateQueries({ queryKey: ['spare_profiles'] })
            return { changed: updates.size, missing }
          }}
          onClose={() => setImporting(false)}
        />
      )}


      {error && <Alert kind="error">{error}</Alert>}

      <div className="sm:flex sm:items-center sm:gap-3">
        <div className="relative sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            className="input pl-9"
            placeholder="Search by name or employee code"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {/* Counted, so the filter answers the question before it is used:
            "how many admins are there" is usually the whole reason
            somebody came looking. */}
        <select
          className="input mt-3 sm:mt-0 sm:w-56"
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value as typeof roleFilter)}
          aria-label="Filter by role"
        >
          <option value="all">Everyone ({counts.all})</option>
          {SPARE_ROLES.map(r => (
            <option key={r.value} value={r.value}>{r.label} ({counts[r.value] ?? 0})</option>
          ))}
          <option value="admin">Admins ({counts.admin})</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-ink-200">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
            <tr>
              <th className="px-3 py-2.5">Employee</th>
              <th className="px-3 py-2.5">Role in Spare</th>
              <th className="px-3 py-2.5">Also admin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {filtered.slice(0, 200).map(r => (
              <tr key={r.id} className={clsx(!r.active && 'opacity-50')}>
                <td className="px-3 py-2.5">
                  <span className="font-medium text-ink-900">{r.full_name}</span>
                  <span className="ml-2 text-ink-400">{r.ecode}</span>
                  {!r.active && <span className="ml-2 badge bg-ink-100 text-ink-500">Inactive</span>}
                </td>
                {/* One of three. A job, and everybody has exactly one. */}
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {SPARE_ROLES.map(role => (
                      <button
                        key={role.value}
                        title={role.hint}
                        aria-pressed={r.role === role.value}
                        disabled={setAccess.isPending}
                        onClick={() => setAccess.mutate({ id: r.id, role: role.value })}
                        className={clsx(
                          'badge cursor-pointer transition-colors disabled:opacity-50',
                          r.role === role.value
                            ? 'bg-ink-900 text-onInk hover:bg-cyrixRed-700 hover:text-white'
                            : 'bg-ink-100 text-ink-400 hover:bg-ink-200',
                        )}
                      >
                        {role.label}
                      </button>
                    ))}
                  </div>
                </td>
                {/* Separate, because it is not one of them. A manager who
                    maintains the custom fields is both, and the old
                    four-way choice made granting the keys take the job
                    away. */}
                <td className="px-3 py-2.5">
                  <label className="inline-flex cursor-pointer items-center gap-2" title={ADMIN_HINT}>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[color:var(--score-accent)]"
                      checked={r.is_spare_admin}
                      disabled={setAccess.isPending}
                      onChange={e => setAccess.mutate({ id: r.id, is_spare_admin: e.target.checked })}
                    />
                    <span className="text-xs text-ink-500">Admin</span>
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {filtered.length > 200 && (
        <p className="text-sm text-ink-500">
          Showing the first 200. Search to narrow it down.
        </p>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------------
 * BEMMP
 *
 * Its roster lives in this database, so who may open BEMMP and in what
 * capacity is answerable here rather than from inside the module.
 *
 * Three separate questions, kept separate because they are independent in
 * the business — the original Andhra login is a Director who nonetheless
 * sees only Andhra:
 *
 *   role       what they can do
 *   contracts  which contracts they see at all
 *   area       which slice of a contract, when they should not see it whole
 *
 * And a fourth, a switch rather than a question: whether they have Cyra,
 * BEMMP's assistant. Off for everybody unless ticked here (the user, 23 Sep:
 * "defaulty make everyone as disabled"; BEMMP 0011_cyra_access.sql). BEMMP
 * hides the button without it and its endpoint refuses the call.
 *
 * The area lists are read from the dataset rows rather than declared here.
 * Districts are a property of the ticket data and a hard-coded fourteen
 * goes stale the day a contract gains one; 0063 records them beside the
 * pointer so this screen can offer them without downloading 5 MB of
 * tickets to find out what they are.
 * ------------------------------------------------------------------- */
interface BemmpProfile {
  id: string
  code: string
  full_name: string | null
  role: string
  scope: string[] | null
  zones: string[] | null
  districts: string[] | null
  cyra: boolean | null
}

interface DatasetRow {
  state: string
  zones: string[] | null
  districts: string[] | null
}

const BEMMP_ROLES: { value: string; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'director', label: 'Director' },
  { value: 'divisional_manager', label: 'Divisional manager' },
  { value: 'zonal_manager', label: 'Zonal manager' },
  { value: 'district_incharge', label: 'District in-charge' },
  { value: 'project_head', label: 'Project head' },
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'purchase', label: 'Purchase' },
  // Fills the PM checklists; every other role reads them (BEMMP 0014; the user, 31 Oct: "add engineer").
  { value: 'engineer', label: 'Engineer' },
]

/**
 * The contracts BEMMP runs. Structural, not data — BEMMP's STATES list in
 * shared/schema.mjs is the same three.
 */
const CONTRACTS: { id: string; label: string }[] = [
  { id: 'kl', label: 'Kerala' },
  { id: 'ap', label: 'Andhra' },
  // The user, 23 Sep: "up also should come".
  { id: 'up', label: 'Uttar Pradesh' },
  // A project of its own in BEMMP, not a contract export (BEMMP 0012; the user, 31 Oct).
  { id: 'mt', label: 'Medtronic' },
  { id: 'pm', label: 'PM checklist' },
  // A module like the others (KPI 0279; the user, 11 Nov): ticked here, roles on the Quotation tracker sub-tab.
  { id: 'qt', label: 'Quotation tracker' },
  // Care 360 module (BEMMP 62756ae, 25 Nov): two contracts under one tile.
  { id: 'c360', label: 'Care 360' },
  { id: 'pvt', label: 'Private Service' },
  // Given per person like Care 360 (BEMMP 0107; the user, 3 Dec); roles on the Calibration sub-tab.
  { id: 'cal', label: 'Calibration' },
  // One time service (BEMMP 0112; the user, 10 Dec): ticked here, roles on the Quotation tracker sub-tab.
  { id: 'ots', label: 'OTS' },
]

/** BEMMP's Quotation tracker (BEMMP 0015, 0027; the user, 11 Nov): one role each, engineers under a Team Lead. */
const QT_ROLES: { value: string; label: string }[] = [
  { value: '', label: 'Off' },
  { value: 'engineer', label: 'Engineer' },
  { value: 'team_lead', label: 'Team Lead' },
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'purchase', label: 'Purchase' },
  { value: 'pv', label: 'PV' },
  { value: 'observer', label: 'Observer' },
  { value: 'maker', label: 'Quotation maker' },
  // OTS only (BEMMP 0112; the user, 10 Dec).
  { value: 'sales_engineer', label: 'Sales engineer' },
]
/**
 * A Coordinator is Service or Sales (the user, 10 Dec: "sales coord only in this flow, serv coord our normal quot flow"):
 * Service is the tracker's 'coordinator', who also takes a new OTS; Sales is 'sales_coordinator', in OTS only.
 * Picked as Coordinator, then Service or Sales; listed and counted apart.
 */
const QT_ALL: { value: string; label: string }[] = [
  ...QT_ROLES.map(r => (r.value === 'coordinator' ? { ...r, label: 'Service coordinator' } : r)),
  { value: 'sales_coordinator', label: 'Sales coordinator' },
]
const QT_SALES = ['sales_engineer', 'sales_coordinator']
/** The teams an observer can watch (BEMMP 0037). */
const QT_OBSERVED = ['engineer', 'team_lead', 'coordinator', 'purchase', 'pv']

interface QtPerson {
  employee_id: string
  ecode: string
  name: string
  role: string
  lead: boolean
  team_lead_ecode: string | null
  observes?: string | null
}

function QuotationCell({ code, person, teamLeads, busy, onSave, onTry, onRemove }: {
  code: string
  person: QtPerson | undefined
  teamLeads: QtPerson[]
  busy: boolean
  onSave: (p: { ecode: string; role: string; lead: boolean; team_lead_ecode: string | null; observes?: string | null }) => void
  /** Saved as an engineer with the reporting manager as Team Lead (BEMMP 0045); false when the manager is not one. */
  onTry: (p: { ecode: string; role: string; lead: boolean; team_lead_ecode: string | null }) => Promise<boolean>
  onRemove: (employeeId: string) => void
}) {
  // Engineer: the reporting manager is the Team Lead when the manager is one (the user, 12 Nov);
  // otherwise it waits here until a Team Lead is chosen.
  const [pending, setPending] = useState<string | null>(null)
  const role = pending ?? person?.role ?? ''
  const lead = person?.lead ?? false
  const coordinator = role === 'coordinator' || role === 'sales_coordinator'
  return (
    <div className="grid min-w-44 grid-cols-1 gap-1.5 sm:grid-cols-2">
      <select
        className="input h-8 py-0 text-sm"
        value={role === 'sales_coordinator' ? 'coordinator' : role}
        disabled={busy}
        onChange={e => {
          const v = e.target.value
          if (!v) { setPending(null); if (person) onRemove(person.employee_id); return }
          if (v === 'engineer' && !person?.team_lead_ecode) {
            setPending('engineer')
            void onTry({ ecode: code, role: 'engineer', lead, team_lead_ecode: null }).then(ok => { if (ok) setPending(null) })
            return
          }
          setPending(null)
          // Coordinator keeps Service or Sales as it was; a new one starts as Service.
          const to = v === 'coordinator' && role === 'sales_coordinator' ? 'sales_coordinator' : v
          onSave({ ecode: code, role: to, lead: QT_SALES.includes(to) ? false : lead, team_lead_ecode: v === 'engineer' ? person?.team_lead_ecode ?? null : null })
        }}
      >
        {QT_ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
      </select>
      {coordinator && person && (
        <select className="input h-8 py-0 text-sm" value={role === 'sales_coordinator' ? 'sales' : 'service'} disabled={busy}
          aria-label="Service or Sales coordinator"
          onChange={e => onSave({ ecode: code, role: e.target.value === 'sales' ? 'sales_coordinator' : 'coordinator', lead: e.target.value === 'sales' ? false : lead, team_lead_ecode: null })}>
          <option value="service">Service</option>
          <option value="sales">Sales</option>
        </select>
      )}
      {role === 'engineer' && (
        <select
          className={clsx('input h-8 py-0 text-sm', pending && 'border-cyrixRed-600')}
          value={pending ? '' : person?.team_lead_ecode ?? ''}
          disabled={busy}
          onChange={e => {
            if (!e.target.value) return
            setPending(null)
            onSave({ ecode: code, role: 'engineer', lead, team_lead_ecode: e.target.value })
          }}
        >
          <option value="">Team Lead…</option>
          {teamLeads.map(t => <option key={t.ecode} value={t.ecode}>{t.name} ({t.ecode})</option>)}
        </select>
      )}
      {/* An observer watches one team's dashboard (BEMMP 0037; the user, 11 Nov). */}
      {role === 'observer' && person && (
        <select className="input h-8 py-0 text-sm" value={person.observes ?? ''} disabled={busy}
          onChange={e => onSave({ ecode: code, role: 'observer', lead, team_lead_ecode: null, observes: e.target.value || null })}>
          <option value="">Observes every team</option>
          {QT_ROLES.filter(r => QT_OBSERVED.includes(r.value)).map(r => <option key={r.value} value={r.value}>Observes {r.label}</option>)}
        </select>
      )}
      {person && !pending && !QT_SALES.includes(person.role) && (
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-500">
          <input
            type="checkbox"
            className="h-3.5 w-3.5 accent-[color:var(--score-accent)]"
            checked={lead}
            disabled={busy}
            onChange={e => onSave({ ecode: code, role: person.role, lead: e.target.checked, team_lead_ecode: person.team_lead_ecode, observes: person.observes ?? null })}
          />
          Lead
        </label>
      )}
    </div>
  )
}

function BemmpTab() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)

  const { data, isLoading } = useQuery({
    queryKey: ['bemmp_profiles'],
    queryFn: async () => {
      const all: BemmpProfile[] = []
      for (let from = 0; ; from += 1000) {
        const page = await supabase
          .from('profile')
          .select('id, code, full_name, role, scope, zones, districts, cyra')
          .order('code')
          .range(from, from + 999)
        if (page.error) throw page.error
        const rows = (page.data ?? []) as BemmpProfile[]
        all.push(...rows)
        if (rows.length < 1000) return all
      }
    },
  })

  /*
   * Only the people given the BEMMP tile (the user, 31 Oct): nobody else has
   * anything here to set. Under module_grants, so a tile given or taken on
   * the Logins tab refreshes this list too.
   */
  const { data: holders, isLoading: holdersLoading } = useQuery({
    queryKey: ['module_grants', 'bemmp'],
    queryFn: async () => {
      const codes = new Set<string>()
      for (let from = 0; ; from += 1000) {
        const page = await supabase
          .from('employee_modules')
          // Named: employee_modules points at employees twice (the person, and granted_by).
          .select('employees!employee_modules_employee_id_fkey(ecode)')
          .eq('module_code', 'bemmp')
          .order('employee_id')
          .range(from, from + 999)
        if (page.error) throw page.error
        const rows = (page.data ?? []) as unknown as Array<{ employees: { ecode: string } }>
        rows.forEach(r => codes.add(r.employees.ecode))
        if (rows.length < 1000) return codes
      }
    },
  })
  const people = useMemo(
    () => (data ?? []).filter(r => holders?.has(r.code)),
    [data, holders])

  /** What the published exports say the zones are. */
  const { data: datasets } = useQuery({
    queryKey: ['bemmp_datasets'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('dataset').select('state, zones, districts')
      if (error) throw error
      return (data ?? []) as DatasetRow[]
    },
  })

  const zoneOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const d of datasets ?? []) for (const z of d.zones ?? []) seen.add(z)
    return [...seen].sort((a, b) => a.localeCompare(b))
  }, [datasets])

  const districtOptions = useMemo(() => {
    const seen = new Set<string>()
    for (const d of datasets ?? []) for (const x of d.districts ?? []) seen.add(x)
    return [...seen].sort((a, b) => a.localeCompare(b))
  }, [datasets])

  /*
   * Districts are picked in a dialog rather than inline, and that is not a
   * cosmetic choice. There are fourteen of them; as chips on every row that
   * is several hundred controls on the page, and each one saving on click
   * means four round trips to assign four districts. The dialog collects
   * the whole set and saves once — which is exactly why BEMMP's own screen
   * does it this way.
   */
  const [picking, setPicking] = useState<BemmpProfile | null>(null)
  // Modules in a pop-up (the user, 11 Nov): the column stays one button however many modules there are.
  const [modsFor, setModsFor] = useState<string | null>(null)
  const [draft, setDraft] = useState<string[]>([])

  const update = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<BemmpProfile> }) => {
      const { error } = await supabase.from('profile').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['bemmp_profiles'] }),
    onError: (e) => setError(friendlyError(e)),
  })

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return people
    return people.filter(r =>
      r.code.toLowerCase().includes(q) ||
      (r.full_name ?? '').toLowerCase().includes(q))
  }, [people, search])

  const cyraOn = useMemo(() => people.filter(r => r.cyra).length, [people])

  const { data: qtPeople } = useQuery({
    queryKey: ['qt_people'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('qt_people_list')
      if (error) throw error
      return (data ?? []) as QtPerson[]
    },
  })
  const qtByCode = useMemo(() => new Map((qtPeople ?? []).map(p => [p.ecode, p])), [qtPeople])
  const teamLeads = useMemo(() => (qtPeople ?? []).filter(p => p.role === 'team_lead'), [qtPeople])
  const qtSave = useMutation({
    mutationFn: async (p: { ecode: string; role: string; lead: boolean; team_lead_ecode: string | null; observes?: string | null }) => {
      const { error } = await supabase.rpc('qt_save_person', { p })
      if (error) throw error
    },
    onSuccess: () => { setError(null); qc.invalidateQueries({ queryKey: ['qt_people'] }) },
    onError: (e) => setError(friendlyError(e)),
  })
  const qtRemove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('qt_remove_person', { p_employee: id })
      if (error) throw error
    },
    onSuccess: () => { setError(null); qc.invalidateQueries({ queryKey: ['qt_people'] }) },
    onError: (e) => setError(friendlyError(e)),
  })

  // Sub-tabs (the user, 11 Nov): BEMMP's own access, then each sub-module's settings.
  // The sub-tab is in the address too, so a reload stays on it (the user, 25 Nov).
  type BemmpSub = 'access' | 'qt' | 'makers' | 'templates' | 'cal'
  const [sub, setSubState] = useState<BemmpSub>(() => {
    const v = new URLSearchParams(window.location.search).get('sub')
    return (['access', 'qt', 'makers', 'templates', 'cal'].includes(v ?? '') ? v : 'access') as BemmpSub
  })
  const setSub = (v: BemmpSub) => {
    setSubState(v)
    const u = new URL(window.location.href)
    u.searchParams.set('sub', v)
    window.history.replaceState(window.history.state, '', u)
  }
  const [makerCode, setMakerCode] = useState('')
  const [makerOff, setMakerOff] = useState<string | null>(null)
  const [qtRole, setQtRole] = useState('all')
  const [qtSort, setQtSort] = useState<{ key: 'name' | 'role' | 'tl'; asc: boolean }>({ key: 'role', asc: true })

  if (isLoading || holdersLoading) return <PageLoader />

  const subTabs = (
    <div className="flex gap-1.5 overflow-x-auto">
      {([['access', 'Access'], ['qt', 'Quotation tracker'], ['makers', 'Quotation makers'], ['templates', 'Templates'], ['cal', 'Calibration']] as const).map(([id, label]) => (
        <button key={id} type="button" aria-pressed={sub === id} onClick={() => setSub(id)}
          className={clsx('badge shrink-0 cursor-pointer px-3 py-1.5 text-sm transition-colors',
            sub === id ? 'bg-ink-900 text-onInk' : 'bg-ink-100 text-ink-500 hover:bg-ink-200')}>
          {label}
        </button>
      ))}
    </div>
  )

  /*
   * Quotation makers (BEMMP 0060/0061; the user, 16 Nov: "only sw admin need that access, move to sw admin"): people who
   * only make quotations, not in the tracker's workflow. Given here by E-code; they get BEMMP with the Quotations page.
   */
  if (sub === 'cal') return <CalAdmin header={subTabs} />

  if (sub === 'templates') return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink-900">BEMMP</h2>
        <p className="mt-0.5 text-sm text-ink-500">Quotation templates</p>
      </div>
      {subTabs}
      <QtTemplatesLog />
    </div>
  )

  if (sub === 'makers') {
    const q = search.trim().toLowerCase()
    const makers = (qtPeople ?? []).filter(p => p.role === 'maker')
      .filter(p => !q || p.ecode.toLowerCase().includes(q) || (p.name ?? '').toLowerCase().includes(q))
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
    const typed = makerCode.trim().toLowerCase()
    const everyone = data ?? []
    const exact = everyone.some(r => r.code.toLowerCase() === typed)
    const suggest = typed.length < 2 || exact ? [] : everyone
      .filter(r => r.code.toLowerCase().includes(typed) || (r.full_name ?? '').toLowerCase().includes(typed))
      .slice(0, 8)
    const add = () => {
      const code = makerCode.trim().toUpperCase()
      if (!code) { setError('Write the E-code.'); return }
      const was = qtByCode.get(code)
      if (was && was.role !== 'maker') { setError(`${was.name} (${code}) is ${QT_ALL.find(r => r.value === was.role)?.label ?? was.role} in the tracker. Change the role on the Quotation tracker tab.`); return }
      qtSave.mutate({ ecode: code, role: 'maker', lead: false, team_lead_ecode: null }, { onSuccess: () => setMakerCode('') })
    }
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-ink-900">BEMMP</h2>
          <p className="mt-0.5 text-sm text-ink-500">Quotation makers {(qtPeople ?? []).filter(p => p.role === 'maker').length}</p>
        </div>
        {subTabs}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_14rem_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className="input pl-9" placeholder="Search by name or employee code" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          {/* Name or E-code, with suggestions (the user, 16 Nov: "need option to type name also, suggestions"). */}
          <div className="relative">
            <input className="input" placeholder="Name or E-code" value={makerCode}
              onChange={e => { setMakerCode(e.target.value); setError(null) }}
              onKeyDown={e => { if (e.key === 'Enter') { if (suggest.length === 1) setMakerCode(suggest[0].code); else add() } }}
              aria-label="Name or E-code" autoComplete="off" />
            {suggest.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-ink-200 bg-white py-1 shadow-lg dark:bg-ink-50">
                {suggest.map(r => (
                  <li key={r.id}>
                    <button type="button" className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-ink-100"
                      onClick={() => { setMakerCode(r.code); setError(null) }}>
                      <span className="truncate font-medium text-ink-900">{r.full_name}</span>
                      <span className="shrink-0 text-ink-400">{r.code}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className="btn-primary" onClick={add} disabled={qtSave.isPending}>
            {qtSave.isPending ? 'Adding…' : 'Add'}
          </button>
        </div>
        {error && <Alert kind="error">{error}</Alert>}
        <div className="overflow-x-auto rounded-xl border border-ink-200">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
              <tr><th className="px-3 py-2.5">Employee</th><th className="px-3 py-2.5" /></tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {!makers.length && <tr><td className="px-3 py-4 text-ink-400" colSpan={2}>No Quotation maker.</td></tr>}
              {makers.map(p => (
                <tr key={p.employee_id}>
                  <td className="px-3 py-2.5"><span className="font-medium text-ink-900">{p.name}</span><span className="ml-2 text-ink-400">{p.ecode}</span></td>
                  <td className="px-3 py-2.5 text-right">
                    {makerOff === p.employee_id ? (
                      <span className="inline-flex flex-wrap items-center justify-end gap-2">
                        <span className="text-ink-600">Remove {p.name}?</span>
                        <button type="button" className="btn-danger !py-1.5 text-sm" disabled={qtRemove.isPending}
                          onClick={() => qtRemove.mutate(p.employee_id, { onSuccess: () => setMakerOff(null) })}>Remove</button>
                        <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setMakerOff(null)}>Cancel</button>
                      </span>
                    ) : (
                      <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setMakerOff(p.employee_id)}>Remove</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  if (sub === 'qt') {
    const roleLabel = (v: string) => QT_ALL.find(r => r.value === v)?.label ?? ''
    const tlName = (c: string | null) => (c && qtByCode.get(c)?.name) || ''
    const q = search.trim().toLowerCase()
    // Ticked for the Quotation tracker or OTS (0112): a Sales engineer needs OTS only.
    const inQt = (r: { scope?: string[] | null }) => (r.scope ?? []).some(x => x === 'qt' || x === 'ots')
    const rows = people
      .filter(inQt)
      .map(r => ({ r, p: qtByCode.get(r.code) }))
      .filter(({ r, p }) => (qtRole === 'all' || (qtRole === '' ? !p : p?.role === qtRole))
        && (!q || r.code.toLowerCase().includes(q) || (r.full_name ?? '').toLowerCase().includes(q)))
      .sort((a, b) => {
        const v = (x: typeof a) => qtSort.key === 'name' ? (x.r.full_name ?? '')
          : qtSort.key === 'role' ? (x.p ? String(QT_ALL.findIndex(t => t.value === x.p!.role)).padStart(2, '0') : '99')
          : tlName(x.p?.team_lead_ecode ?? null) || '~'
        return (qtSort.asc ? 1 : -1) * (v(a).localeCompare(v(b)) || (a.r.full_name ?? '').localeCompare(b.r.full_name ?? ''))
      })
    const count = (v: string) => people.filter(r => inQt(r) && qtByCode.get(r.code)?.role === v).length
    const QTh = ({ k, label }: { k: 'name' | 'role' | 'tl'; label: string }) => (
      <th className="px-3 py-2.5">
        <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-ink-900"
          onClick={() => setQtSort(s => s.key === k ? { key: k, asc: !s.asc } : { key: k, asc: true })}>
          {label}<span className="text-[10px]">{qtSort.key === k ? (qtSort.asc ? '▲' : '▼') : '↕'}</span>
        </button>
      </th>
    )
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-ink-900">BEMMP</h2>
          <p className="mt-0.5 text-sm text-ink-500">
            {QT_ALL.filter(r => r.value).map(r => `${r.label} ${count(r.value)}`).join(' · ')}
          </p>
        </div>
        {subTabs}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className="input pl-9" placeholder="Search by name or employee code"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <select className="input" value={qtRole} onChange={e => setQtRole(e.target.value)}>
            <option value="all">All roles</option>
            {QT_ALL.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto rounded-xl border border-ink-200">
          <table className="w-full text-sm">
            <thead className="bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
              <tr>
                <QTh k="name" label="Employee" />
                <QTh k="role" label="Role" />
                <QTh k="tl" label="Team Lead" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {rows.slice(0, 300).map(({ r, p }) => (
                <tr key={r.id}>
                  <td className="px-3 py-2.5 align-top">
                    <span className="font-medium text-ink-900">{r.full_name}</span>
                    <span className="ml-2 text-ink-400">{r.code}</span>
                    {p && <span className="sr-only">{roleLabel(p.role)}</span>}
                  </td>
                  <td className="px-3 py-2.5 align-top" colSpan={2}>
                    <QuotationCell
                      code={r.code}
                      person={p}
                      teamLeads={teamLeads}
                      busy={qtSave.isPending || qtRemove.isPending}
                      onSave={x => qtSave.mutate(x)}
                      onTry={async x => {
                        try { await supabase.rpc('qt_save_person', { p: x }).then(({ error }) => { if (error) throw error }) }
                        catch { return false }
                        qc.invalidateQueries({ queryKey: ['qt_people'] })
                        return true
                      }}
                      onRemove={id => qtRemove.mutate(id)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink-900">BEMMP</h2>
        <p className="mt-0.5 text-sm text-ink-500">
          {filtered.length} of {people.length} people · Cyra on for {cyraOn}
        </p>
      </div>

      {subTabs}


      {error && <Alert kind="error">{error}</Alert>}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          className="input pl-9"
          placeholder="Search by name or employee code"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-ink-200">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
            <tr>
              <th className="px-3 py-2.5">Employee</th>
              <th className="px-3 py-2.5">Role</th>
              <th className="px-3 py-2.5">BEMMP modules</th>
              <th className="px-3 py-2.5">Area</th>
              <th className="px-3 py-2.5">Cyra</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {filtered.slice(0, 200).map(r => {
              const scope = r.scope ?? []
              const zone = (r.zones ?? [])[0] ?? ''
              const byDistrict = (r.districts ?? []).length > 0
              return (
                <tr key={r.id}>
                  <td className="px-3 py-2.5">
                    <span className="font-medium text-ink-900">{r.full_name}</span>
                    <span className="ml-2 text-ink-400">{r.code}</span>
                  </td>

                  <td className="px-3 py-2.5">
                    <select
                      className="input h-8 py-0 text-sm"
                      value={r.role}
                      disabled={update.isPending}
                      onChange={e => update.mutate({ id: r.id, patch: { role: e.target.value } })}
                    >
                      {BEMMP_ROLES.map(role => (
                        <option key={role.value} value={role.value}>{role.label}</option>
                      ))}
                    </select>
                  </td>

                  <td className="px-3 py-2.5">
                    {(() => {
                      const held = CONTRACTS.filter(c => scope.includes(c.id))
                      return (
                        <button type="button" onClick={() => setModsFor(r.id)}
                          title={held.map(c => c.label).join(', ') || 'No modules'}
                          className={clsx('flex w-52 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs hover:border-ink-400',
                            held.length ? 'border-ink-200 text-ink-700' : 'border-cyrixRed-600/60 text-cyrixRed-600')}>
                          <span className="min-w-0 flex-1 truncate">
                            {held.length ? <><span className="font-semibold text-ink-900">{held.length}</span> · {held.map(c => c.label).join(', ')}</> : 'Sees nothing'}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                        </button>
                      )
                    })()}
                  </td>

                  <td className="px-3 py-2.5">
                    {/* Zone or districts, never both: a zone is a whole set of
                        districts, so holding both would leave two answers to
                        "what does this person see". Choosing a zone clears the
                        districts, which is the rule BEMMP's own server applies. */}
                    <select
                      className="input h-8 py-0 text-sm"
                      value={byDistrict ? '__districts__' : zone}
                      disabled={update.isPending
                        || (zoneOptions.length === 0 && districtOptions.length === 0)}
                      onChange={e => {
                        if (e.target.value === '__districts__') {
                          setDraft(r.districts ?? [])
                          setPicking(r)
                          return
                        }
                        update.mutate({
                          id: r.id,
                          patch: {
                            // Choosing a zone clears the districts: a zone is a
                            // whole set of them, so holding both would leave two
                            // answers to what this person sees.
                            zones: e.target.value ? [e.target.value] : [],
                            districts: [],
                          },
                        })
                      }}
                    >
                      <option value="">Everything</option>
                      {zoneOptions.map(z => <option key={z} value={z}>{z}</option>)}
                      {districtOptions.length > 0 && (
                        <option value="__districts__">
                          {byDistrict
                            ? `${(r.districts ?? []).length} districts — change`
                            : 'Choose districts…'}
                        </option>
                      )}
                    </select>
                    {byDistrict && (
                      <p className="mt-1 max-w-56 truncate text-xs text-ink-500"
                         title={(r.districts ?? []).join(', ')}>
                        {(r.districts ?? []).join(', ')}
                      </p>
                    )}
                  </td>

                  <td className="px-3 py-2.5">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[color:var(--score-accent)]"
                        checked={Boolean(r.cyra)}
                        disabled={update.isPending}
                        onChange={e => update.mutate({ id: r.id, patch: { cyra: e.target.checked } })}
                        aria-label={`Cyra for ${r.full_name ?? r.code}`}
                      />
                      <span className="text-xs text-ink-500">{r.cyra ? 'On' : 'Off'}</span>
                    </label>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {filtered.length > 200 && (
        <p className="text-sm text-ink-500">
          Showing the first 200. Search to narrow it down.
        </p>
      )}
      {/* The whole set, saved once. */}
      {modsFor && (() => {
        const r = people.find(x => x.id === modsFor)
        if (!r) return null
        const scope = r.scope ?? []
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={e => { if (e.target === e.currentTarget) setModsFor(null) }}>
            <div className="card w-full max-w-sm p-4" role="dialog" aria-modal="true" aria-label={`BEMMP modules for ${r.full_name ?? r.code}`}>
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="font-medium text-ink-900">BEMMP modules · {r.full_name ?? r.code}</p>
                <button type="button" className="btn-icon" onClick={() => setModsFor(null)} aria-label="Close"><X className="h-4 w-4" /></button>
              </div>
              <div className="space-y-1">
                {CONTRACTS.map(c => {
                  const on = scope.includes(c.id)
                  return (
                    <label key={c.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-ink-800 hover:bg-ink-100">
                      <input type="checkbox" className="h-4 w-4 rounded border-ink-300" checked={on}
                        disabled={update.isPending || qtRemove.isPending}
                        onChange={async () => {
                          // Taking the tracker away takes the tracker role too; refused while the person holds open requests.
                          const qp = qtByCode.get(r.code)
                          const left = scope.filter(x => x !== c.id)
                          if (on && qp && (c.id === (QT_SALES.includes(qp.role) ? 'ots' : 'qt') || ((c.id === 'qt' || c.id === 'ots') && !left.some(x => x === 'qt' || x === 'ots')))) {
                            try { await qtRemove.mutateAsync(qp.employee_id) } catch { return }
                          }
                          update.mutate({ id: r.id, patch: { scope: on ? scope.filter(x => x !== c.id) : [...scope, c.id] } })
                        }} />
                      {c.label}
                    </label>
                  )
                })}
              </div>
              {error && <p className="mt-2 text-xs text-cyrixRed-600">{error}</p>}
              <div className="mt-3 flex justify-end">
                <button type="button" className="btn-primary" onClick={() => setModsFor(null)}>Done</button>
              </div>
            </div>
          </div>
        )
      })()}

      {picking && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-shade/60 p-0 sm:items-center sm:p-4"
          onClick={() => setPicking(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-ink-900">
              Districts for {picking.full_name}
            </h3>
            <p className="mt-1 hidden text-sm text-ink-500 sm:block">
              Choosing districts clears any zone. Ticking none is the same as
              Everything.
            </p>

            <div className="mt-4 grid gap-1.5 sm:grid-cols-2">
              {districtOptions.map(d => {
                const on = draft.includes(d)
                return (
                  <label key={d} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-ink-700 hover:bg-ink-50">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => setDraft(prev =>
                        on ? prev.filter(x => x !== d) : [...prev, d])}
                    />
                    <span className="truncate">{d}</span>
                  </label>
                )
              })}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setPicking(null)}>
                Cancel
              </button>
              <button
                className="btn-primary"
                disabled={update.isPending}
                onClick={() => {
                  update.mutate({
                    id: picking.id,
                    patch: { districts: draft, zones: [] },
                  })
                  setPicking(null)
                }}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

/**
 * One row of a share table, whichever thing is being shared out.
 *
 * Managers, functions and departments are the same shape once you stop
 * looking at what they are called: a name, how many of that group have
 * signed in, how many there are, and the share. Keeping them one shape is
 * what lets one table, one filter and one drawing serve all three instead
 * of three of each drifting apart.
 */
type Share = {
  key: string
  name: string
  /** Shown under the name where there is one — a code, a department. */
  note?: string
  here: number
  total: number
  /** How many of total have an approved KPI for this financial year. */
  kpiSet: number
  /** kpiSet as a share of total, 0 to 100. */
  kpiPct: number
  /** How many of total have had at least one month scored by their manager. */
  scored: number
  /** scored as a share of total, 0 to 100. */
  scoredPct: number
  pct: number
  /** Managers only: whether the manager has signed in themselves. */
  selfIn?: boolean
}

/** What the share table can be sorted by. */
type ShareSortKey = 'name' | 'self' | 'pct' | 'here' | 'kpiPct' | 'kpiSet' | 'scoredPct' | 'scored'

/**
 * The share rows in the order the table and the saved image both show.
 *
 * Null keeps the report's own order, lowest sign-in rate first. Ties keep
 * the bigger group first and then the name, so two clicks on the same
 * heading never shuffle rows that were level.
 */
function sortShares(rows: readonly Share[], key: ShareSortKey | null, asc: boolean): readonly Share[] {
  if (!key) return rows
  const dir = asc ? 1 : -1
  const num = (r: Share): number =>
    key === 'self' ? (r.selfIn ? 1 : 0)
    : key === 'pct' ? r.pct
    : key === 'here' ? r.here
    : key === 'kpiPct' ? r.kpiPct
    : key === 'kpiSet' ? r.kpiSet
    : key === 'scoredPct' ? r.scoredPct
    : r.scored
  return [...rows].sort((a, b) => {
    const c = key === 'name' ? a.name.localeCompare(b.name) : num(a) - num(b)
    return c * dir || b.total - a.total || a.name.localeCompare(b.name)
  })
}

/** The HR Employees screen's words for an assignment's status, so the two read alike. */
const KPI_LABEL: Record<string, string> = {
  active: 'Approved',
  pending_approval: 'Awaiting approval',
  draft: 'Draft',
  rejected: 'Sent back',
  not_set_up: 'Not set up',
}

const SHARE_BAR = (pct: number) =>
  pct >= 80 ? 'bg-emerald-400' : pct >= 50 ? 'bg-amber-400' : 'bg-cyrixRed-500'

/**
 * A share as a bar, because a column of percentages is one nobody reads to
 * the bottom of, and the bottom is the part worth reading.
 *
 * One component for signing in and for KPI set-up, so the two bars cannot
 * come to disagree about what half looks like.
 */
function ShareBar({ pct }: { pct: number }) {
  return (
    <span className="block h-1.5 w-full rounded-full bg-ink-100">
      <span
        className={clsx('block h-full rounded-full', SHARE_BAR(pct))}
        style={{ width: Math.max(pct, 2) + '%' }}
      />
    </span>
  )
}

function ShareTable({ label, rows, showSelf, sortKey, asc, onSort }: {
  label: string
  rows: readonly Share[]
  showSelf?: boolean
  sortKey: ShareSortKey | null
  asc: boolean
  onSort: (key: ShareSortKey) => void
}) {
  if (rows.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-ink-500">Nothing matches that search.</p>
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-ink-200 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
            <SortHeader label={label} col="name" sortKey={sortKey} asc={asc} onSort={onSort} />
            {showSelf && (
              <SortHeader label="Themselves" col="self" sortKey={sortKey} asc={asc} onSort={onSort} />
            )}
            {/* A percentage, the count behind it and a bar, twice: once for
                signing in and once for KPI set-up, each named for what it
                counts. */}
            <SortHeader label="Signed in %" col="pct" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <SortHeader label="Signed in" col="here" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <th className="px-4 py-2.5" />
            <SortHeader label="KPI set up %" col="kpiPct" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <SortHeader label="KPI set up" col="kpiSet" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <th className="px-4 py-2.5" />
            <SortHeader label="Scored %" col="scoredPct" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <SortHeader label="Scored" col="scored" align="right" sortKey={sortKey} asc={asc} onSort={onSort} />
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map(r => (
            <tr key={r.key} className="hover:bg-ink-50">
              <td className="px-4 py-2.5">
                <span className="font-medium">{r.name}</span>
                {r.note && <span className="ml-2 text-xs text-ink-400">{r.note}</span>}
              </td>
              {showSelf && (
                <td className="px-4 py-2.5">
                  <span className={clsx('badge',
                    r.selfIn ? 'bg-emerald-100 text-emerald-800' : 'bg-cyrixRed-100 text-cyrixRed-800')}>
                    {r.selfIn ? 'Signed in' : 'Never'}
                  </span>
                </td>
              )}
              <td className="px-4 py-2.5 text-right tabular-nums">{Math.round(r.pct)}%</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-ink-500">
                {r.here} / {r.total}
              </td>
              <td className="w-40 px-4 py-2.5">
                <ShareBar pct={r.pct} />
              </td>
              {/* Out of the same people as signing in, so the two read
                  against each other: who has come in, and who has a KPI to
                  come in to. */}
              <td className="px-4 py-2.5 text-right tabular-nums">{Math.round(r.kpiPct)}%</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-ink-500">
                {r.kpiSet} / {r.total}
              </td>
              <td className="w-40 px-4 py-2.5">
                <ShareBar pct={r.kpiPct} />
              </td>
              {/* And how many of them have been scored at all. Out of the
                  same people again, so the three bars read across as one
                  sentence: come in, set up, assessed. */}
              <td className="px-4 py-2.5 text-right tabular-nums">{Math.round(r.scoredPct)}%</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-ink-500">
                {r.scored} / {r.total}
              </td>
              <td className="w-40 px-4 py-2.5">
                <ShareBar pct={r.scoredPct} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Who is actually using it.
 *
 * The logins tab answers "does this person have an account"; this answers
 * "did they ever come in", which is the question a rollout is judged on.
 *
 * Three tables stacked down one page meant scrolling past two to reach the
 * third, and a picture of "the table" could only ever be a picture of one
 * of them. They are sub-tabs now: one on screen at a time, each with its
 * own filter, and the image button draws whichever is showing.
 *
 * Counted from the rows the logins tab already loads, under the same query
 * key — no second request, and no way for the two tabs to disagree about
 * the same population.
 */
export function SummaryTab() {
  const [sub, setSub] = useState<'managers' | 'function' | 'department'>('managers')
  const [q, setQ] = useState('')
  // Up here with the other state: the early returns below come before the
  // rows exist, and a hook may not sit after them.
  const [sortKey, setSortKey] = useState<ShareSortKey | null>(null)
  const [asc, setAsc] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['login_status'],
    queryFn: async () => {
      const all: LoginStatusRow[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .rpc('login_status').order('ecode').range(from, from + 999)
        if (error) throw new Error(friendlyError(error))
        const page = (data ?? []) as LoginStatusRow[]
        all.push(...page)
        if (page.length < 1000) break
      }
      return all
    },
  })

  const stats = useMemo(() => {
    if (!data) return null
    const active = data.filter(r => r.is_active)
    const signedIn = (r: LoginStatusRow) => r.last_sign_in_at != null
    // An approved KPI for this year. A draft, one awaiting approval or one
    // sent back cannot be assessed against yet, so none of those is set up.
    const kpiSetUp = (r: LoginStatusRow) => r.kpi_status === 'active'
    // The question after set-up: has anything been assessed against it.
    // One scored month is the whole test — it is the difference between a
    // KPI on file and a KPI in use.
    const scoredOnce = (r: LoginStatusRow) => (r.months_scored ?? 0) > 0

    // Somebody is a manager because people report to them, not because of
    // a title: the reporting line is what the process actually follows.
    const managerCodes = new Set(
      active.map(r => r.manager_ecode).filter((c): c is string => !!c)
        .map(c => c.toUpperCase()),
    )
    const managers = active.filter(r => managerCodes.has(r.ecode.toUpperCase()))

    /* One counter, three groupings. */
    const tally = (key: (r: LoginStatusRow) => string): Share[] => {
      const m = new Map<string, { total: number; here: number; kpiSet: number; scored: number }>()
      for (const r of active) {
        const k = key(r)
        const e = m.get(k) ?? { total: 0, here: 0, kpiSet: 0, scored: 0 }
        e.total += 1
        if (signedIn(r)) e.here += 1
        if (kpiSetUp(r)) e.kpiSet += 1
        if (scoredOnce(r)) e.scored += 1
        m.set(k, e)
      }
      return [...m.entries()]
        .map(([name, v]) => ({
          key: name, name, ...v, pct: v.total ? (v.here / v.total) * 100 : 0,
          kpiPct: v.total ? (v.kpiSet / v.total) * 100 : 0,
          scoredPct: v.total ? (v.scored / v.total) * 100 : 0,
        }))
        // Worst first: these lists are read to find who to chase.
        .sort((x, y) => x.pct - y.pct || y.total - x.total)
    }

    const team = new Map<string, { here: number; total: number; kpiSet: number; scored: number }>()
    for (const r of active) {
      const m = r.manager_ecode?.toUpperCase()
      if (!m) continue
      const e = team.get(m) ?? { here: 0, total: 0, kpiSet: 0, scored: 0 }
      e.total += 1
      if (signedIn(r)) e.here += 1
      if (kpiSetUp(r)) e.kpiSet += 1
      if (scoredOnce(r)) e.scored += 1
      team.set(m, e)
    }

    return {
      active,
      signedIn_: signedIn,
      total: active.length,
      signedIn: active.filter(signedIn).length,
      managerCount: managers.length,
      managersIn: managers.filter(signedIn).length,
      kpiSetUp: active.filter(kpiSetUp).length,
      scoredOnce: active.filter(scoredOnce).length,
      managerRows: managers
        .map((m): Share => {
          const t = team.get(m.ecode.toUpperCase()) ?? { here: 0, total: 0, kpiSet: 0, scored: 0 }
          return {
            key: m.ecode,
            name: m.full_name,
            note: `${m.ecode}${m.department ? ' · ' + m.department : ''}`,
            selfIn: signedIn(m),
            here: t.here,
            total: t.total,
            kpiSet: t.kpiSet,
            kpiPct: t.total ? (t.kpiSet / t.total) * 100 : 0,
            scored: t.scored,
            scoredPct: t.total ? (t.scored / t.total) * 100 : 0,
            pct: t.total ? (t.here / t.total) * 100 : 0,
          }
        })
        .sort((a, b) => a.pct - b.pct || b.total - a.total),
      functions: tally(r => r.function_name?.trim() || 'No function'),
      depts: tally(r => r.department?.trim() || 'No department'),
    }
  }, [data])

  if (isLoading) return <PageLoader label="Counting sign-ins" />
  if (error) return <Alert kind="error">{(error as Error).message}</Alert>
  if (!stats) return null

  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0)

  const SUBS = [
    ['managers', 'Managers', 'Manager', stats.managerRows],
    ['function', 'By function', 'Function', stats.functions],
    ['department', 'By department', 'Department', stats.depts],
  ] as const

  const current = SUBS.find(s => s[0] === sub) ?? SUBS[0]
  const needle = q.trim().toLowerCase()
  const shown = needle
    ? current[3].filter(r =>
      r.name.toLowerCase().includes(needle) || (r.note ?? '').toLowerCase().includes(needle))
    : current[3]

  // One order for the table and the picture of it, so a saved image is the
  // view on screen and not the default one.
  const sorted = sortShares(shown, sortKey, asc)
  const sortOn = (key: ShareSortKey) => {
    if (sortKey === key) { setAsc(v => !v); return }
    setSortKey(key)
    // Names read A to Z; every count and share reads highest first, the
    // same as the team analysis.
    setAsc(key === 'name')
  }

  /*
    Four sheets, not one.

    "Who has signed in" and "who has not" are the same list with a column
    flipped, and handing somebody one sheet to filter is handing them a
    step they will do wrong once. The summaries travel with them because
    the people reading this are the ones who have to report it, and
    re-deriving a percentage from a name list is where the number stops
    matching the screen.
  */
  const download = () => {
    const line = (r: LoginStatusRow) => ({
      Ecode: r.ecode,
      Name: r.full_name,
      Designation: r.designation ?? '',
      Department: r.department ?? '',
      Function: r.function_name ?? '',
      Manager: r.manager_name ?? '',
      'Manager code': r.manager_ecode ?? '',
      'Signed in': r.last_sign_in_at ? 'Yes' : 'No',
      'Last signed in': r.last_sign_in_at ?? '',
      'Login state': r.login_state,
      'KPI status': KPI_LABEL[r.kpi_status ?? 'not_set_up'] ?? r.kpi_status ?? '',
    })
    const headers = Object.keys(line(stats.active[0]))
    const share = (name: string, label: string, rows: readonly Share[]) => ({
      name,
      headers: [label, 'Signed in', 'People', 'Percent', 'KPI set up', 'KPI set up %'],
      rows: rows.map(r => ({
        [label]: r.note ? `${r.name} (${r.note})` : r.name,
        'Signed in': r.here,
        People: r.total,
        Percent: Math.round(r.pct),
        'KPI set up': r.kpiSet,
        'KPI set up %': Math.round(r.kpiPct),
      })),
    })
    void exportSheets(
      [
        { name: 'Signed in', headers, rows: stats.active.filter(stats.signedIn_).map(line) },
        { name: 'Never signed in', headers, rows: stats.active.filter(r => !stats.signedIn_(r)).map(line) },
        share('By manager', 'Manager', stats.managerRows),
        share('By function', 'Function', stats.functions),
        share('By department', 'Department', stats.depts),
      ],
      'Cyrix-summary-report.xlsx',
    )
  }

  /*
    The table on screen, as a picture, for pasting into a message.

    Drawn on a canvas rather than captured from the page. Capturing the DOM
    needs a library that reimplements CSS layout, and it would photograph
    the screen as it happens to be — mid-scroll, in whichever theme, with
    whatever the browser did to the fonts. This is a figure, not a
    screenshot: drawn once at a fixed size, the same every time.

    Fixed light colours on purpose. It leaves the app and lands in a chat
    window with a theme of its own, and a dark card with dark text is how a
    shared image arrives unreadable.

    It draws what the filter left, because a picture of a table that does
    not match the table is worse than no picture.
  */
  const saveImage = () => {
    // Room for the table's columns in the table's order -- percentage,
    // count and bar for signing in, then the same for KPI set-up -- and no
    // more: a phone shrinks a wider image until its text cannot be read.
    const W = 1600
    const PAD = 32
    /*
      Every row, however many that is.

      It drew the first two dozen and said "and 33 more", which makes the
      picture the one thing it must not be: a version of the table that
      does not match the table. Somebody sharing this is sharing the
      answer, and an answer with a footnote saying the rest is elsewhere
      is not one.

      177 managers is a tall image, and tall is fine — it scrolls in a
      chat window. What is not fine is a canvas nothing will draw, so the
      scale drops to 1x if doubling would take it past what browsers
      allow. Softer, and still there.
    */
    const rows = sorted
    // The headings sit at top - 14 and the rows start at top, 28 apart, so
    // the height is where they finish plus a margin. Sized to the content:
    // a fixed height left a band of white under a short list, which reads
    // as a broken export. A line lower when the view is filtered or sorted,
    // so the line saying so does not sit on the headings.
    const top = needle || sortKey ? 124 : 110
    const H = top + rows.length * 28 + 22

    const canvas = document.createElement('canvas')
    // Twice the size, scaled back: a 1x canvas is soft on every phone this
    // will be opened on. Except where that would exceed the 16,384px a
    // canvas may be, which a few hundred managers would.
    const S = H * 2 > 16000 ? 1 : 2
    canvas.width = W * S
    canvas.height = H * S
    const g = canvas.getContext('2d')
    if (!g) return
    g.scale(S, S)

    const INK = '#0a0a0a'
    const MUTED = '#6b7280'
    const font = (px: number, weight = '400') =>
      `${weight} ${px}px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`

    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, W, H)

    g.fillStyle = INK
    g.font = font(20, '700')
    g.fillText(`Cyrix KPI — sign-ins, ${current[1].toLowerCase()}`, PAD, 42)

    g.fillStyle = MUTED
    g.font = font(12)
    g.fillText(
      `${pct(stats.signedIn, stats.total)}% of ${stats.total.toLocaleString()} employees · `
      + `${pct(stats.managersIn, stats.managerCount)}% of ${stats.managerCount} managers · `
      + `${pct(stats.kpiSetUp, stats.total)}% KPI set up · `
      + `${pct(stats.scoredOnce, stats.total)}% scored at least once · `
      + new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      PAD, 62,
    )
    // What this picture is of when it is not the default view: the search
    // that narrowed it and the order it was put in. A shared image that
    // does not say how it was sorted reads as the default order.
    const sortedBy = sortKey && ({
      name: current[2].toLowerCase(), self: 'themselves', pct: 'signed in %',
      here: 'signed in', kpiPct: 'KPI set up %', kpiSet: 'KPI set up',
      scoredPct: 'scored %', scored: 'scored',
    } as Record<ShareSortKey, string>)[sortKey]
    const order = sortKey === 'name' ? (asc ? 'A to Z' : 'Z to A')
      : sortKey === 'self' ? (asc ? 'not signed in first' : 'signed in first')
      : (asc ? 'lowest first' : 'highest first')
    const viewNote = [
      needle ? `filtered: "${q.trim()}"` : '',
      sortedBy ? `sorted by ${sortedBy}, ${order}` : '',
    ].filter(Boolean).join(' · ')
    if (viewNote) {
      g.fillStyle = MUTED
      g.font = font(12, '600')
      g.fillText(viewNote, PAD, 82)
    }

    /*
      Three blocks, laid out by one rule instead of six offsets.

      Each is a percentage and a count, right-aligned under their headings,
      then a bar: signing in, KPI set-up, and scored at least once. A block
      is the widest text in it plus its gaps -- "KPI SET UP %" is 67px in
      Segoe UI and a four-digit "1188 / 1188" 63px, with room to spare for
      a wider phone font -- and they are placed from the right margin back,
      so a fourth would only need adding to the list.
    */
    const barW = 200
    const BLOCK = 96 + 88 + 16 + barW
    /** Block k, counting 0 from the right-hand margin. */
    const at = (k: number) => {
      const barX = W - PAD - k * BLOCK - barW
      const countRight = barX - 16
      return { barX, countRight, pctRight: countRight - 88 }
    }
    const blocks = [
      { ...at(2), heads: ['SIGNED IN %', 'SIGNED IN'] as const,
        pct: (d: Share) => d.pct, count: (d: Share) => `${d.here} / ${d.total}` },
      { ...at(1), heads: ['KPI SET UP %', 'KPI SET UP'] as const,
        pct: (d: Share) => d.kpiPct, count: (d: Share) => `${d.kpiSet} / ${d.total}` },
      { ...at(0), heads: ['SCORED %', 'SCORED'] as const,
        pct: (d: Share) => d.scoredPct, count: (d: Share) => `${d.scored} / ${d.total}` },
    ]
    // Names stop short of the widest heading beside them, "SIGNED IN %".
    const nameMax = blocks[0].pctRight - 96 - PAD

    g.fillStyle = MUTED
    g.font = font(11, '600')
    g.fillText(current[2].toUpperCase(), PAD, top - 14)
    g.textAlign = 'right'
    for (const b of blocks) {
      g.fillText(b.heads[0], b.pctRight, top - 14)
      g.fillText(b.heads[1], b.countRight, top - 14)
    }
    g.textAlign = 'left'

    // Every bar drawn the one way, in the table's colours for the same
    // shares: the track, then the share, never thinner than a stub.
    const bar = (x: number, y: number, share: number) => {
      g.fillStyle = '#e5e7eb'
      g.beginPath()
      g.roundRect(x, y - 6, barW, 10, 5)
      g.fill()
      g.fillStyle = share >= 80 ? '#34d399' : share >= 50 ? '#fbbf24' : '#e4232a'
      g.beginPath()
      g.roundRect(x, y - 6, Math.max((barW * share) / 100, 4), 10, 5)
      g.fill()
    }

    rows.forEach((d, i) => {
      const y = top + i * 28
      g.fillStyle = INK
      g.font = font(13)
      let name = d.note ? `${d.name} · ${d.note}` : d.name
      // A long name must not run into the numbers beside it.
      while (g.measureText(name).width > nameMax && name.length > 4) {
        name = name.slice(0, -2)
      }
      g.fillText(name === (d.note ? `${d.name} · ${d.note}` : d.name) ? name : name + '…', PAD, y + 4)

      g.textAlign = 'right'
      for (const b of blocks) {
        g.fillStyle = INK
        g.font = font(12, '600')
        g.fillText(`${Math.round(b.pct(d))}%`, b.pctRight, y + 4)
        g.fillStyle = MUTED
        g.font = font(12)
        g.fillText(b.count(d), b.countRight, y + 4)
      }
      g.textAlign = 'left'

      for (const b of blocks) bar(b.barX, y, b.pct(d))
    })

    canvas.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `Cyrix-summary-${sub}.png`
      a.click()
      URL.revokeObjectURL(url)
    })
  }

  return (
    <div className="space-y-4">
      {/* Five across on a wide screen, so the rollout reads as one row:
          who is here, who has signed in, which managers, who has a KPI,
          and who has been assessed on it. */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <StatTile label="Active employees" value={stats.total.toLocaleString()} />
        <StatTile
          label="Have signed in"
          value={pct(stats.signedIn, stats.total) + '%'}
          sub={stats.signedIn.toLocaleString() + ' of ' + stats.total.toLocaleString()}
        />
        <StatTile
          label="Managers signed in"
          value={pct(stats.managersIn, stats.managerCount) + '%'}
          sub={stats.managersIn + ' of ' + stats.managerCount}
        />
        {/* Where "still on the issued password" was. That count was nearly
            everybody, so it told nobody anything; whether people have a KPI
            to be assessed on is what this rollout is chased on. Approved
            only, the same rule as the column in the table below. */}
        <StatTile
          label="KPI set up"
          value={pct(stats.kpiSetUp, stats.total) + '%'}
          sub={stats.kpiSetUp.toLocaleString() + ' of ' + stats.total.toLocaleString() + ' approved'}
        />
        {/* The question after set-up, and the one the rollout is finished
            on: a KPI nobody has scored has not been used yet. One month is
            the test — whether the manager has ever assessed them. */}
        <StatTile
          label="Scored at least once"
          value={pct(stats.scoredOnce, stats.total) + '%'}
          sub={stats.scoredOnce.toLocaleString() + ' of ' + stats.total.toLocaleString() + ' people'}
        />
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 bg-ink-50 px-3 py-2">
          {/* One table at a time. The filter and the image button belong to
              whichever is showing, so they sit in its own header rather
              than above all three. */}
          <div className="flex flex-wrap gap-1">
            {SUBS.map(([id, label,, rows]) => (
              <button
                key={id}
                type="button"
                onClick={() => { setSub(id); setQ(''); setSortKey(null) }}
                className={clsx(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  sub === id
                    ? 'bg-surface text-ink-900 shadow-sm'
                    : 'text-ink-500 hover:text-ink-800',
                )}
              >
                {label}
                <span className="ml-1.5 text-xs text-ink-400">{rows.length}</span>
              </button>
            ))}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400" />
              <input
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder={`Find a ${current[2].toLowerCase()}`}
                className="w-48 rounded-md border border-ink-200 bg-surface py-1.5 pl-8 pr-2 text-sm"
              />
            </div>
            <button onClick={saveImage} className="btn-secondary py-1.5 text-xs">
              <ImageIcon className="h-3.5 w-3.5" /> Save image
            </button>
            <button onClick={download} className="btn-secondary py-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> Export
            </button>
          </div>
        </div>

        <ShareTable
          label={current[2]}
          rows={sorted}
          showSelf={sub === 'managers'}
          sortKey={sortKey}
          asc={asc}
          onSort={sortOn}
        />
      </div>
    </div>
  )
}


const ADMIN_TABS = [
  { id: 'logins', label: 'Logins', short: 'Logins', icon: ShieldAlert, render: () => <LoginsTab /> },
  // Who holds a desk role, and for which modules (the user, 2 Nov).
  { id: 'admins', label: 'Admins', short: 'Admins', icon: ShieldCheck, render: () => <AdminsTab /> },
  // Beside Logins because it reads the same rows: one is the list, the
  // other is what the list adds up to.
  { id: 'summary', label: 'Summary Report', short: 'Summary', icon: BarChart3, render: () => <SummaryTab /> },
  // Each module: assigned, live, used from a date, used % (the user, 26 Nov; 0312).
  { id: 'modules', label: 'Module summary', short: 'Modules', icon: PieChart, render: () => <ModuleSummary /> },
  // KPI belongs beside the other two, not a level above them. It sat in the
  // navigation as a sibling of this whole screen, which made one module's
  // settings look like a different kind of thing from the other two.
  // The portal home (app.cyrix.in): the Rank 1s bar on or off (the user, 10 Nov, 0277).
  { id: 'platform', label: 'Platform', short: 'Platform', icon: LayoutGrid, render: () => <PlatformAdmin /> },
  { id: 'kpi', label: 'KPI', short: 'KPI', icon: Timer, render: () => <KpiTab /> },
  { id: 'spare', label: 'Spare Mapping', short: 'Spare', icon: QrCode, render: () => <SpareTab /> },
  { id: 'bemmp', label: 'BEMMP', short: 'BEMMP', icon: Activity, render: () => <BemmpTab /> },
  // Who works in Revive Lab, in which TRCs, doing what — the same table
  // the module's own admins edit from inside it.
  { id: 'revive', label: 'Revive Lab', short: 'Revive', icon: Wrench, render: () => <ReviveLabAccess /> },
  // Every Digest post from IT, HR and Marketing, deleted ones kept as history (0191).
  { id: 'digest-history', label: 'Digest', short: 'Digest', icon: Newspaper, render: () => <DigestHistory /> },
  // Review and Admin inside CYRA for each person who holds it (0174).
  { id: 'cyra', label: 'Cyra Assist', short: 'Assist', icon: Stethoscope, render: () => <CyraAccess /> },
  // Admin vs director inside Pulse, for people already granted the tile
  // above. Pulse's own data lives outside this database (SQL Server on
  // cyrix-svc01), so this tab calls Pulse's own admin API rather than a
  // Supabase table — see PulseAccess.tsx. Replaces Pulse's own
  // /user-management page.
  // Engineer, Manager, Observer or Admin in Expert Link; only Admin deletes (0335, the user, 9 Dec).
  { id: 'expert', label: 'Expert Link', short: 'Expert', icon: Headset, render: () => <ExpertLinkAccess /> },
  { id: 'pulse', label: 'Pulse', short: 'Pulse', icon: Gauge, render: () => <PulseAccess /> },
  // Whether photographs are required, what each mode pays, and deleting a
  // claim by its number — the module's own settings, also on its Rates page.
  { id: 'travel', label: 'Travel Expense', short: 'Travel', icon: Navigation, render: () => <TravelAdmin /> },
  // Workplace keeps its settings in its own app; this says what is set where and opens it
  // (the user, 13 Nov: "why workspace is not available here on this tabs section").
  { id: 'workplace', label: 'Workplace', short: 'Workplace', icon: Building2, render: () => <WorkplaceAdmin /> },
  // A message to people's phones and desktops; HR has the same page (0154).
  { id: 'notify', label: 'Send notification', short: 'Notify', icon: BellRing, render: () => <SendNotification desk="sw" /> },
  // IT posts to Cyrix Digest from here; HR has it in its own menu (0163).
  { id: 'digest', label: 'Cyrix Digest', short: 'Digest', icon: Newspaper, render: () => <DigestAdmin /> },
  // Last, because it is the only tab that is somebody else's work
  // rather than a setting. Everything to its left is configuration;
  // this is a queue with people waiting in it.
  {
    id: 'support', label: 'Support', short: 'Support', icon: LifeBuoy,
    render: () => <SupportDeskQueue desk="software" enabled />,
  },
] as const

/**
 * Which build is on screen, and how long it has been there.
 *
 * The question this answers is "has my change gone out yet?", which was
 * being answered by reloading and squinting at whether something looked
 * different. So the relative time leads: "4 minutes ago" settles it at a
 * glance, where a timestamp still has to be compared against the clock.
 *
 * The exact time and the commit are underneath rather than hidden in a
 * tooltip — a tooltip is nothing on the phone half of these admins use,
 * and the commit is what turns "it deployed" into "it deployed *this*".
 *
 * Ticks every half minute. A page left open on a second monitor saying
 * "just now" an hour later is worse than no answer, because it reads as
 * a deploy that has only just landed.
 */
function BuildStamp() {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick(n => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])

  const built = new Date(__BUILD_TIME__)
  if (Number.isNaN(built.getTime())) return null

  const mins = Math.floor((Date.now() - built.getTime()) / 60_000)
  const ago =
    mins < 1 ? 'just now'
    : mins < 60 ? `${mins} minute${mins === 1 ? '' : 's'} ago`
    : mins < 60 * 24 ? `${Math.floor(mins / 60)} hour${mins < 120 ? '' : 's'} ago`
    : `${Math.floor(mins / 1440)} day${mins < 2880 ? '' : 's'} ago`

  return (
    <p className="text-xs leading-tight text-ink-400 sm:text-right">
      Deployed <span className="font-medium text-ink-600">{ago}</span>
      <span className="mt-0.5 block">
        {built.toLocaleString(undefined, {
          day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
        })}
        {' · '}
        <span className="font-mono">{__BUILD_SHA__}</span>
      </span>
    </p>
  )
}

/**
 * One administration screen for every module rather than one per app.
 *
 * Each module used to be administered from inside itself, which meant
 * knowing which app a question belonged to before you could answer it, and
 * signing into that app to do it. Everything answerable from this database
 * is answerable here; the one tab that still points elsewhere says why.
 */
export default function SwAdmin() {
  // IT_ADMIN (0151): the Logins tab, and (0152) Support with IT's own queue.
  const { isSwAdmin, isItAdmin, desks } = useAuth()
  // IT posts to Cyrix Digest from its own page now, opened from the portal (the user, 2 Nov).
  const TABS = isSwAdmin
    ? ADMIN_TABS.filter(t => t.id !== 'digest')
    // IT sees the modules SW Admin ticked for it (0246): Logins, Support, or both.
    : ADMIN_TABS.filter(t => (t.id === 'logins' && (!isItAdmin || desks.it?.includes('Logins')))
      || (t.id === 'support' && isItAdmin && desks.it?.includes('Support')))
  const deskHere = isSwAdmin ? 'software' : 'it'
  // The open tab is in the address, so a reload stays on it (the user, 12 Oct: "on reload im
  // going to logins tab").
  type TabId = (typeof ADMIN_TABS)[number]['id']
  const [tab, setTabState] = useState<TabId>(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    return (ADMIN_TABS.some(x => x.id === t) ? t : 'logins') as TabId
  })
  const setTab = (t: TabId) => {
    setTabState(t)
    const u = new URL(window.location.href)
    u.searchParams.set('tab', t)
    window.history.replaceState(window.history.state, '', u)
  }
  const active = TABS.find(t => t.id === tab) ?? TABS[0]
  const stackRef = useStackLabels()
  // Posts and notifications waiting for SW Admin, on the Digest tab (0299).
  const { data: digestWaiting = 0 } = useQuery({ queryKey: ['digest_waiting_count'], enabled: isSwAdmin, refetchInterval: 60_000,
    queryFn: async () => ((await supabase.rpc('digest_waiting_count')).data as number | null) ?? 0 })

  /*
    How many people are waiting, on the tab rather than only inside it.
    Four of these five tabs are settings that sit still; this one fills up
    on its own, and until the number was on the tab the only way to find
    out somebody had asked something was to open it and look. Which means
    an administrator who did not think to look did not answer.
  */
  const { data: waiting } = useOpenTicketCount(deskHere, isSwAdmin || isItAdmin)
  // New feedback on Travel Expense, as waiting tickets on Support (the user, 14 Nov: "anything is new, show a counter").
  const newFeedback = useNewFeedbackCount(isSwAdmin)
  const counts: Record<string, number> = { support: waiting ?? 0, travel: newFeedback, 'digest-history': digestWaiting }

  return (
    <div className="space-y-5 lg:space-y-0">
      {/* Phone: the heading row. A computer puts it at the head of the side list, so the section starts at the top
          (the user, 13 Nov: "this much are wasted"). */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 lg:hidden">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-ink-900">
          <ShieldAlert className="h-5 w-5 text-cyrixRed-600" />
          Administration
        </h1>
        <BuildStamp />
      </div>

      {/*
        Desktop: the sections down the side, as BEMMP (the user, 13 Nov: "should we make sw admin ... like bemmp?",
        then "wow nice, build it"): fifteen names no longer scroll sideways under the heading.
      */}
      <div className="lg:grid lg:grid-cols-[14rem_minmax(0,1fr)] lg:items-start lg:gap-6">
        <nav className="nav-scroll sticky top-20 hidden max-h-[calc(100vh-6rem)] flex-col gap-0.5 self-start overflow-y-auto border-r border-ink-200 py-1 pr-3 lg:flex" aria-label="Sections">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              aria-current={t.id === tab ? 'page' : undefined}
              className={clsx(
                'flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-sm font-medium transition-colors',
                t.id === tab ? 'text-ink-900' : 'text-ink-500 hover:bg-ink-100 hover:text-ink-800',
              )}
              style={t.id === tab ? { background: `rgb(${tintOf(t.id)} / 0.14)` } : undefined}
            >
              <t.icon className="h-4.5 w-4.5 shrink-0" style={{ color: `rgb(${tintOf(t.id)})` }} />
              <span className="min-w-0 flex-1 truncate">{t.label}</span>
              {!!counts[t.id] && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-cyrixRed-600 px-1.5 text-[11px] font-bold text-white">
                  {counts[t.id] > 99 ? '99+' : counts[t.id]}
                </span>
              )}
            </button>
          ))}
          <div className="mt-4 px-3 [&_p]:!text-left"><BuildStamp /></div>
        </nav>

        {/* pb for the bar below, which is fixed and would otherwise sit over the last row of whichever table is open. */}
        <div ref={stackRef} className="stack-phone min-w-0 pb-20 lg:pb-0">
          {active.id === 'support' ? <SupportDeskQueue key={deskHere} desk={deskHere} enabled /> : active.render()}
        </div>
      </div>

      <PhoneSections tabs={TABS} tab={active.id} counts={counts} onPick={id => setTab(id as TabId)} />
    </div>
  )
}

/*
  Phone: one bar at the bottom naming the open section; pressing it opens every section as a grid of named tiles
  (the user, 13 Nov: fifteen icons in a row had become "L… A… S…"). A tile closes it; so does a press outside, or Escape.
*/
function PhoneSections({ tabs, tab, counts, onPick }: {
  tabs: ReadonlyArray<(typeof ADMIN_TABS)[number]>; tab: string; counts: Record<string, number>; onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  const cur = tabs.find(t => t.id === tab) ?? tabs[0]
  if (!cur) return null
  const Badge = ({ id }: { id: string }) => (counts[id] ?? 0) > 0
    ? <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyrixRed-600 px-1 text-[10px] font-bold text-white">{counts[id] > 99 ? '99+' : counts[id]}</span>
    : null
  const elsewhere = Object.entries(counts).some(([id, n]) => id !== cur.id && n > 0)
  return (
    <>
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" aria-hidden="true" />}
      <nav ref={box} className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-200 bg-surface px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 lg:hidden" aria-label="Sections">
        {open && (
          <div className="mb-2 grid max-h-[60vh] grid-cols-3 gap-2 overflow-y-auto pb-1">
            {tabs.map(t => (
              <button key={t.id} type="button" onClick={() => { onPick(t.id); setOpen(false) }}
                aria-current={t.id === tab ? 'page' : undefined}
                className={clsx('flex min-w-0 flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-xs font-medium',
                  t.id === tab ? 'text-ink-900' : 'border-ink-200 text-ink-600 active:bg-ink-100')}
                style={t.id === tab ? { borderColor: `rgb(${tintOf(t.id)})`, background: `rgb(${tintOf(t.id)} / 0.14)` } : undefined}>
                <span className="relative"><t.icon className="h-5 w-5" style={{ color: `rgb(${tintOf(t.id)})` }} /><Badge id={t.id} /></span>
                <span className="w-full truncate text-center">{t.short}</span>
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="flex w-full items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-semibold text-ink-900"
          style={{ background: `rgb(${tintOf(cur.id)} / 0.14)` }}>
          <span className="relative"><cur.icon className="h-5 w-5" style={{ color: `rgb(${tintOf(cur.id)})` }} />{!open && elsewhere && <span className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-cyrixRed-600" />}</span>
          <span className="min-w-0 flex-1 truncate text-left">{cur.label}</span>
          {(counts[cur.id] ?? 0) > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-cyrixRed-600 px-1.5 text-[11px] font-bold text-white">{counts[cur.id] > 99 ? '99+' : counts[cur.id]}</span>}
          <ChevronDown className={clsx('h-5 w-5 transition-transform', open && 'rotate-180')} />
        </button>
      </nav>
    </>
  )
}

/** Each section's colour: the portal tile's for a module (Platform index.css), its own for the rest (the user, 13 Nov). */
const TINT: Record<string, string> = {
  logins: '225 29 72', admins: '2 132 199', summary: '5 150 105', platform: '71 85 105', kpi: '217 119 6', spare: '147 51 234',
  bemmp: '13 148 136', revive: '37 99 235', 'digest-history': '124 58 237', digest: '124 58 237', cyra: '220 38 38',
  pulse: '8 145 178', travel: '219 39 119', workplace: '161 98 7', notify: '234 88 12', support: '79 70 229',
}
const tintOf = (id: string) => TINT[id] ?? '113 113 122'

/**
 * On a phone each table row is a box (.stack-phone in index.css); this writes each column's name onto its cells so
 * the box can say what each value is. Watches the section, as its tables load and change after it opens.
 */
function useStackLabels() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const label = () => {
      root.querySelectorAll('table').forEach(t => {
        const heads = [...t.querySelectorAll('thead th')].map(h => (h as HTMLElement).innerText.replace(/[↑↓↕⇅]/g, '').trim())
        t.querySelectorAll('tbody > tr').forEach(tr => {
          [...tr.children].forEach((td, i) => {
            const want = heads[i] ?? ''
            if (td.getAttribute('data-label') !== want) td.setAttribute('data-label', want)
            // Dates are left to a computer (the user, 13 Nov: "in mobile that date columns not needed").
            const dated = /^(added$|date$|when$|last |.*(updated|changed|sign-in|signed in|set on|created))/i.test(want)
            if (dated !== td.hasAttribute('data-dated')) td.toggleAttribute('data-dated', dated)
          })
        })
      })
    }
    label()
    const mo = new MutationObserver(label)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
  return ref
}

// Gemini's long refusals in one short line (the user, 25 Nov: "too much"): "no free quota: 3.1-pro · busy: 3.8-flash, 3.7-flash".
function shortAi(ai: string): { model: string; why: string } {
  const ok = ai.startsWith('ok')
  const [head, tried = ''] = ai.replace(/^ok\s*/, '').split(' · tried ')
  const failed = ok ? tried : ai
  const groups = new Map<string, Set<string>>()
  for (const m of failed.matchAll(/((?:gemini-|openai\/)[\w.-]+):\s*([^·]*)/g)) {
    const why = /quota/i.test(m[2]) ? 'no free quota' : /demand|overload|busy|unavailable/i.test(m[2]) ? 'busy' : /timeout|abort/i.test(m[2]) ? 'too slow' : 'failed'
    const name = m[1].replace(/^gemini-|^openai\//, '').replace(/-preview.*$/, '')
    if (!groups.has(why)) groups.set(why, new Set())
    groups.get(why)!.add(name)
  }
  const why = [...groups].map(([w, s]) => `${w}: ${[...s].join(', ')}`).join(' · ')
  return { model: ok ? head : '', why: why || (ok ? '' : ai.slice(0, 80)) }
}

/*
 * BEMMP → Templates (KPI 0311; the user, 25 Nov): each quotation template, who uploaded it, and whether Gemini read it
 * — the model that answered, or every reason it did not. SW Admin only; the people uploading never see this.
 */
type QtTemplateRow = { id: string; name: string; kind: string; by_name: string | null; by_ecode: string | null; created_at: string; updated_at: string; ai: string | null }
function QtTemplatesLog() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['qt_templates_log'],
    queryFn: async () => { const { data, error } = await supabase.rpc('qt_templates_log'); if (error) throw error; return (data ?? []) as QtTemplateRow[] },
  })
  const [q, setQ] = useState('')
  const [gem, setGem] = useState<'all' | 'read' | 'not'>('all')
  const [sort, setSort] = useState<{ key: 'name' | 'by' | 'at'; asc: boolean }>({ key: 'at', asc: false })
  if (isLoading) return <PageLoader />
  if (error) return <p className="text-sm text-cyrixRed-600">{friendlyError(error)}</p>
  const read = (r: QtTemplateRow) => !!r.ai && r.ai.startsWith('ok')
  const s = q.trim().toLowerCase()
  const rows = (data ?? [])
    .filter(r => !s || r.name.toLowerCase().includes(s) || (r.by_name ?? '').toLowerCase().includes(s) || (r.by_ecode ?? '').toLowerCase().includes(s))
    .filter(r => gem === 'all' || (gem === 'read') === read(r))
    .sort((a, b) => {
      const v = (x: QtTemplateRow) => sort.key === 'name' ? x.name : sort.key === 'by' ? (x.by_name ?? '') : x.updated_at
      return (sort.asc ? 1 : -1) * v(a).localeCompare(v(b))
    })
  const head = (k: typeof sort.key, label: string) => (
    <button type="button" className="inline-flex items-center gap-1" onClick={() => setSort(o => ({ key: k, asc: o.key === k ? !o.asc : k !== 'at' }))}>
      {label}<span className="text-[10px]">{sort.key === k ? (sort.asc ? '▲' : '▼') : '↕'}</span>
    </button>
  )
  const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input className="input pl-9" placeholder="Search by template, name or employee code" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <select className="input" value={gem} onChange={e => setGem(e.target.value as typeof gem)} aria-label="Gemini">
          <option value="all">Gemini: all</option>
          <option value="read">Read by Gemini</option>
          <option value="not">Not read</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl border border-ink-200">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs font-semibold uppercase tracking-wider text-ink-500">
            <tr>
              <th className="px-4 py-3">{head('name', 'Template')}</th>
              <th className="px-4 py-3">{head('by', 'Uploaded by')}</th>
              <th className="px-4 py-3">{head('at', 'Uploaded')}</th>
              <th className="px-4 py-3">Gemini</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} className="border-t border-ink-100 align-top">
                <td className="px-4 py-3 font-medium text-ink-900">{r.name}</td>
                <td className="px-4 py-3 text-ink-700">{r.by_name ?? '—'}{r.by_ecode && <span className="text-ink-400"> ({r.by_ecode})</span>}</td>
                <td className="whitespace-nowrap px-4 py-3 text-ink-600">{when(r.updated_at)}</td>
                <td className="px-4 py-3">
                  {read(r) ? <><span className="badge bg-green-100 text-green-800">{shortAi(r.ai!).model || 'Read'}</span>{shortAi(r.ai!).why && <div className="mt-1 text-xs text-ink-400">{shortAi(r.ai!).why}</div>}</>
                    : r.ai ? <span className="text-xs text-cyrixRed-700">{shortAi(r.ai).why}</span>
                    : <span className="text-xs text-ink-400">Before Gemini</span>}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-ink-400">No templates</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
