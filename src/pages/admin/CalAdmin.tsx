/**
 * SW Admin → BEMMP → Calibration (BEMMP 0104; the user, 2 Dec 2026). Everybody in Calibration with their role —
 * the role decides the form (Engineer: visits; Coordinator: office counts) — who they report to and "Sees everyone";
 * add, change, remove; and Open to everybody (off: only E9999 and E6666 see it).
 */
import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { supabase, friendlyError } from '@/lib/supabase'
import { Alert, PageLoader } from '@/components/ui'

type CalPerson = {
  employee_id: string; ecode: string; name: string; active: boolean; role: string; sees_all: boolean; can_enter?: boolean
  reports_to: string | null; reports_to_name: string | null; last: string | null
}
const ROLES = [
  { value: 'engineer', label: 'Engineer' },
  { value: 'coordinator', label: 'Coordinator' },
  { value: 'lead', label: 'Team lead' },
  { value: 'manager', label: 'Manager' },
  { value: 'observer', label: 'Observer' },
]
const roleLabel = (v: string) => ROLES.find(r => r.value === v)?.label ?? v
const dayText = (at: string | null) => at ? new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : '—'
type SortKey = 'name' | 'role' | 'to' | 'last'

export default function CalAdmin({ header }: { header: React.ReactNode }) {
  const qc = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'name', asc: true })
  const [editing, setEditing] = useState<string | null>(null)   // employee_id, or 'new'
  const [draft, setDraft] = useState({ ecode: '', role: 'engineer', reports_to: '', sees_all: false, can_enter: false })
  const [off, setOff] = useState<string | null>(null)
  const [liveAsk, setLiveAsk] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['cal_admin'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('cal_admin_list')
      if (error) throw error
      return data as { live: boolean; people: CalPerson[] }
    },
  })
  const { data: everyone } = useQuery({
    queryKey: ['cal_admin_employees'],
    queryFn: async () => {
      const out: { ecode: string; full_name: string }[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('employees').select('ecode, full_name').eq('is_active', true).order('ecode').range(from, from + 999)
        if (error) throw error
        out.push(...(data ?? []))
        if ((data ?? []).length < 1000) return out
      }
    },
  })
  const done = { onSuccess: () => { setErr(null); qc.invalidateQueries({ queryKey: ['cal_admin'] }) }, onError: (e: unknown) => setErr(friendlyError(e)) }
  const save = useMutation({
    mutationFn: async (p: typeof draft) => { const { error } = await supabase.rpc('cal_admin_save', { p }); if (error) throw error },
    ...done,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.rpc('cal_admin_remove', { p_employee: id }); if (error) throw error },
    ...done,
  })
  const live = useMutation({
    mutationFn: async (v: boolean) => { const { error } = await supabase.rpc('cal_admin_live', { p_live: v }); if (error) throw error },
    ...done,
  })

  const people = data?.people ?? []
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const v = (p: CalPerson) => sort.key === 'name' ? p.name : sort.key === 'role' ? String(ROLES.findIndex(r => r.value === p.role))
      : sort.key === 'to' ? (p.reports_to_name ?? '~') : (p.last ?? '')
    return people
      .filter(p => (!role || p.role === role) && (!q || p.ecode.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)))
      .sort((a, b) => (sort.asc ? 1 : -1) * (v(a).localeCompare(v(b)) || a.name.localeCompare(b.name)))
  }, [people, search, role, sort])

  if (isLoading) return <PageLoader />

  const count = (v: string) => people.filter(p => p.role === v).length
  const open = (p?: CalPerson) => {
    setErr(null); setOff(null)
    setEditing(p ? p.employee_id : 'new')
    setDraft(p ? { ecode: p.ecode, role: p.role, reports_to: p.reports_to ?? '', sees_all: p.sees_all, can_enter: !!p.can_enter } : { ecode: '', role: 'engineer', reports_to: '', sees_all: false, can_enter: false })
  }
  const typed = draft.ecode.trim().toLowerCase()
  const suggest = editing !== 'new' || typed.length < 2 || (everyone ?? []).some(r => r.ecode.toLowerCase() === typed) ? []
    : (everyone ?? []).filter(r => r.ecode.toLowerCase().includes(typed) || (r.full_name ?? '').toLowerCase().includes(typed)).slice(0, 8)
  const submit = () => {
    if (!draft.ecode.trim()) { setErr('Write the E-code.'); return }
    if (editing === 'new' && people.some(p => p.ecode.toUpperCase() === draft.ecode.trim().toUpperCase())) { setErr(`${draft.ecode.trim().toUpperCase()} is already in Calibration.`); return }
    save.mutate(draft, { onSuccess: () => setEditing(null) })
  }

  const Th = ({ k, label, className }: { k: SortKey; label: string; className?: string }) => (
    <th className={clsx('px-3 py-2.5', className)}>
      <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-ink-900"
        onClick={() => setSort(s => s.key === k ? { key: k, asc: !s.asc } : { key: k, asc: true })}>
        {label}<span className="text-[10px]">{sort.key === k ? (sort.asc ? '▲' : '▼') : '↕'}</span>
      </button>
    </th>
  )

  const form = (
    <div className="space-y-3 rounded-xl border border-ink-200 p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_11rem]">
        <div className="relative">
          <input className="input" placeholder="Name or E-code" value={draft.ecode} disabled={editing !== 'new'} autoComplete="off"
            aria-label="Name or E-code" onChange={e => { setDraft(d => ({ ...d, ecode: e.target.value })); setErr(null) }} />
          {suggest.length > 0 && (
            <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-ink-200 bg-white py-1 shadow-lg dark:bg-ink-50">
              {suggest.map(r => (
                <li key={r.ecode}>
                  <button type="button" className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-ink-100"
                    onClick={() => setDraft(d => ({ ...d, ecode: r.ecode }))}>
                    <span className="truncate font-medium text-ink-900">{r.full_name}</span><span className="shrink-0 text-ink-400">{r.ecode}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <select className="input" aria-label="Role" value={draft.role} onChange={e => setDraft(d => ({ ...d, role: e.target.value }))}>
          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm text-ink-700">
          <input type="checkbox" checked={draft.sees_all} onChange={e => setDraft(d => ({ ...d, sees_all: e.target.checked }))} />Sees everyone
        </label>
        {/* An observer or manager may also enter visits (BEMMP 0118; the user, 14 Dec). */}
        {(draft.role === 'observer' || draft.role === 'manager') && (
          <label className="inline-flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" checked={draft.can_enter} onChange={e => setDraft(d => ({ ...d, can_enter: e.target.checked }))} />Can enter visits
          </label>
        )}
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => { setEditing(null); setErr(null) }}>Cancel</button>
          <button type="button" className="btn-primary" disabled={save.isPending} onClick={submit}>{save.isPending ? 'Saving…' : editing === 'new' ? 'Add' : 'Save'}</button>
        </span>
      </div>
      {err && <Alert kind="error">{err}</Alert>}
    </div>
  )

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-ink-900">BEMMP</h2>
        <p className="mt-0.5 text-sm text-ink-500">{ROLES.map(r => `${r.label} ${count(r.value)}`).join(' · ')}</p>
      </div>
      {header}

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ink-200 px-4 py-3">
        <span className="font-medium text-ink-900">Open to everybody</span>
        <span className={clsx('badge', data?.live ? 'bg-emerald-100 text-emerald-700' : 'bg-ink-100 text-ink-500')}>{data?.live ? 'On' : 'Off · E9999, E6666 only'}</span>
        <span className="ml-auto inline-flex flex-wrap items-center gap-2">
          {liveAsk ? (
            <>
              <span className="text-sm text-ink-600">{data?.live ? 'Close Calibration to everybody but E9999 and E6666?' : `Open Calibration to all ${people.length} people in the list?`}</span>
              <button type="button" className={data?.live ? 'btn-danger !py-1.5 text-sm' : 'btn-primary !py-1.5 text-sm'} disabled={live.isPending}
                onClick={() => live.mutate(!data?.live, { onSuccess: () => setLiveAsk(false) })}>{data?.live ? 'Close' : 'Open'}</button>
              <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setLiveAsk(false)}>Cancel</button>
            </>
          ) : (
            <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setLiveAsk(true)}>{data?.live ? 'Close' : 'Open'}</button>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_12rem_auto]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input className="input pl-9" placeholder="Search by name or employee code" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <select className="input" value={role} onChange={e => setRole(e.target.value)} aria-label="Role">
          <option value="">All roles</option>
          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
        <button type="button" className="btn-primary" onClick={() => open()}>Add person</button>
      </div>
      {editing === 'new' && form}
      {err && editing === null && <Alert kind="error">{err}</Alert>}

      <div className="overflow-x-auto rounded-xl border border-ink-200">
        <table className="w-full text-sm">
          <thead className="bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
            <tr><Th k="name" label="Employee" /><Th k="role" label="Role" /><Th k="to" label="Reports to" /><Th k="last" label="Last entry" /><th className="px-3 py-2.5" /></tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {!rows.length && <tr><td className="px-3 py-4 text-ink-400" colSpan={5}>Nobody.</td></tr>}
            {rows.map(p => editing === p.employee_id ? (
              <tr key={p.employee_id}><td className="px-3 py-2.5" colSpan={5}>{form}</td></tr>
            ) : (
              <tr key={p.employee_id} className={clsx(!p.active && 'opacity-50')}>
                <td className="px-3 py-2.5"><span className="font-medium text-ink-900">{p.name}</span><span className="ml-2 text-ink-400">{p.ecode}</span></td>
                <td className="px-3 py-2.5 whitespace-nowrap">{roleLabel(p.role)}{p.sees_all && <span className="badge ml-2 bg-ink-100 text-ink-500">Sees everyone</span>}{p.can_enter && <span className="badge ml-2 bg-ink-100 text-ink-500">Enters visits</span>}</td>
                <td className="px-3 py-2.5">{p.reports_to ? <>{p.reports_to_name} <span className="text-ink-400">({p.reports_to})</span></> : <span className="text-ink-400">—</span>}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{dayText(p.last)}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {off === p.employee_id ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="text-ink-600">Remove {p.name}?</span>
                      <button type="button" className="btn-danger !py-1.5 text-sm" disabled={remove.isPending} onClick={() => remove.mutate(p.employee_id, { onSuccess: () => setOff(null) })}>Remove</button>
                      <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => setOff(null)}>Cancel</button>
                    </span>
                  ) : (
                    <span className="inline-flex gap-2">
                      <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => open(p)}>Change</button>
                      <button type="button" className="btn-secondary !py-1.5 text-sm" onClick={() => { setOff(p.employee_id); setEditing(null) }}>Remove</button>
                    </span>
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
