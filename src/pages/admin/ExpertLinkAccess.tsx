/**
 * Software Admin → Expert Link (KPI 0335; the user, 9 Dec: "in this expert link tab, ie observer, admin, eng, manager,
 * so admin can only delete tickets"). Admin is a tick on top of the role (0336; "admin should be check box").
 *
 * Everybody with the Expert Link tile, one role each. With none set, a person follows the organisation (Expert Link
 * staff are Engineers, whoever has them below is a Manager), shown as "Auto". Setting a role also gives the tile, so
 * an Observer from another team is added here by ECODE.
 */
import { useDeferredValue, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronsUpDown, Headset, Search, UserPlus } from 'lucide-react'
import { supabase, friendlyError } from '@/lib/supabase'
import { Alert, EmptyState, Spinner, StatTile } from '@/components/ui'

type Role = 'engineer' | 'manager' | 'observer'
const ROLES: Array<[Role, string]> = [['engineer', 'Engineer'], ['manager', 'Manager'], ['observer', 'Observer']]
const label = (r: Role | null) => ROLES.find(x => x[0] === r)?.[1] ?? 'None'

interface Row {
  employee_id: string; ecode: string; full_name: string; designation: string | null; function_name: string | null
  set: Role | null; auto: Role | null; role: Role | null; admin: boolean; admin_fixed: boolean; tile: boolean
  updated_at: string | null; updated_by_name: string | null; updated_by_ecode: string | null
}
type SortKey = 'name' | 'role' | 'updated'
type Only = Role | 'admin' | ''

export default function ExpertLinkAccess() {
  const qc = useQueryClient()
  const key = ['expert', 'access']
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('cel_access_list')
      if (error) throw new Error(friendlyError(error))
      return data as Row[]
    },
  })
  const [q, setQ] = useState('')
  const needle = useDeferredValue(q.trim().toLowerCase())
  const [only, setOnly] = useState<Only>('')
  const [sort, setSort] = useState<{ k: SortKey; asc: boolean }>({ k: 'name', asc: true })
  const [failed, setFailed] = useState<string | null>(null)
  const [add, setAdd] = useState<{ ecode: string; role: Role; admin: boolean }>({ ecode: '', role: 'observer', admin: false })
  const [addErr, setAddErr] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async ({ ecode, role }: { ecode: string; role: Role | null }) => {
      const { error } = await supabase.rpc('set_cel_role', { p_ecode: ecode, p_role: role })
      if (error) throw new Error(friendlyError(error))
    },
    onMutate: () => setFailed(null),
    onError: e => setFailed(e instanceof Error ? e.message : 'Could not save that.'),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const tick = useMutation({
    mutationFn: async ({ ecode, on }: { ecode: string; on: boolean }) => {
      const { error } = await supabase.rpc('set_cel_admin', { p_ecode: ecode, p_on: on })
      if (error) throw new Error(friendlyError(error))
    },
    onMutate: () => setFailed(null),
    onError: e => setFailed(e instanceof Error ? e.message : 'Could not save that.'),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const adding = useMutation({
    mutationFn: async () => {
      if (!add.ecode.trim()) throw new Error('Type the ECODE.')
      const { error } = await supabase.rpc('set_cel_role', { p_ecode: add.ecode.trim(), p_role: add.role })
      if (error) throw new Error(friendlyError(error))
      if (add.admin) {
        const r = await supabase.rpc('set_cel_admin', { p_ecode: add.ecode.trim(), p_on: true })
        if (r.error) throw new Error(friendlyError(r.error))
      }
    },
    onMutate: () => setAddErr(null),
    onSuccess: () => { setAdd(a => ({ ...a, ecode: '', admin: false })); void qc.invalidateQueries({ queryKey: key }) },
    onError: e => setAddErr(e instanceof Error ? e.message : 'Could not add.'),
  })

  const rows = data ?? []
  const shown = useMemo(() => {
    const list = rows.filter(r => (!only || (only === 'admin' ? r.admin : r.role === only))
      && (!needle || r.full_name.toLowerCase().includes(needle) || r.ecode.toLowerCase().includes(needle)))
    const v = (r: Row) => (sort.k === 'name' ? r.full_name.toLowerCase() : sort.k === 'role' ? label(r.role) : r.updated_at ?? '')
    return list.sort((a, b) => (v(a) < v(b) ? -1 : v(a) > v(b) ? 1 : 0) * (sort.asc ? 1 : -1))
  }, [rows, only, needle, sort])

  if (isLoading) return <div className="flex justify-center py-16"><Spinner className="h-6 w-6 text-ink-400" /></div>
  if (error) return <Alert kind="error">{error instanceof Error ? error.message : 'Could not load Expert Link access.'}</Alert>

  const Th = ({ k, children, center }: { k?: SortKey; children: React.ReactNode; center?: boolean }) => {
    const on = k && sort.k === k
    const Icon = on ? (sort.asc ? ArrowUp : ArrowDown) : ChevronsUpDown
    return (
      <th className={`px-4 py-2.5 font-medium ${center ? 'text-center' : ''}`} aria-sort={on ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
        {k ? (
          <button type="button" className="inline-flex items-center gap-1 uppercase hover:text-ink-900" onClick={() => setSort(on ? { k, asc: !sort.asc } : { k, asc: true })}>
            {children}<Icon className={`h-3.5 w-3.5 ${on ? 'text-ink-900' : 'text-ink-300'}`} />
          </button>
        ) : children}
      </th>
    )
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <StatTile label="People with Expert Link" value={rows.length} />
        {ROLES.map(([k, l]) => <StatTile key={k} label={l} value={rows.filter(r => r.role === k).length} />)}
        <StatTile label="Admin" value={rows.filter(r => r.admin).length} />
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-end gap-2">
          <label className="w-36">
            <span className="mb-1 block text-xs font-semibold text-ink-600">ECODE</span>
            <input className="input !py-1.5" placeholder="E1234" value={add.ecode} onChange={e => setAdd({ ...add, ecode: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter') adding.mutate() }} />
          </label>
          <label className="w-40">
            <span className="mb-1 block text-xs font-semibold text-ink-600">Role</span>
            <select className="input !py-1.5" value={add.role} onChange={e => setAdd({ ...add, role: e.target.value as Role })}>
              {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-ink-700">
            <input type="checkbox" className="h-4 w-4 cursor-pointer accent-cyrixRed-600" checked={add.admin} onChange={e => setAdd({ ...add, admin: e.target.checked })} />
            Admin
          </label>
          <button type="button" className="btn-primary !py-1.5" disabled={adding.isPending} onClick={() => adding.mutate()}>
            {adding.isPending ? <Spinner className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />} Add
          </button>
        </div>
        {addErr && <p className="mt-2 text-sm text-cyrixRed-600" role="alert">{addErr}</p>}
      </div>

      {failed && <Alert kind="error">{failed}</Alert>}

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-200 bg-ink-50 px-3 py-2">
          <h3 className="flex items-center gap-2 px-1 text-sm font-semibold text-ink-800">
            <Headset className="h-4 w-4 text-ink-400" /> Expert Link
          </h3>
          <select className="input !w-auto !py-1.5 ml-auto" value={only} onChange={e => setOnly(e.target.value as Only)} aria-label="Role">
            <option value="">All roles</option>
            {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="admin">Admin</option>
          </select>
          <label className="relative w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input className="input !py-1.5 !pl-8" placeholder="Name or code" value={q} onChange={e => setQ(e.target.value)} />
          </label>
        </div>

        {shown.length === 0 ? (
          <div className="p-4"><EmptyState icon={Headset} title={q || only ? 'Nobody matches that' : 'Nobody has Expert Link yet'} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-200 text-left text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <Th k="name">Employee</Th>
                  {ROLES.map(([k, l]) => <Th key={k} center>{l}</Th>)}
                  <Th center>Admin</Th>
                  <Th k="role">Set as</Th>
                  <Th k="updated">Last updated</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {shown.map(r => (
                  <tr key={r.employee_id} className="hover:bg-ink-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink-900">{r.full_name}</p>
                      <p className="text-xs text-ink-500">{r.ecode}{r.function_name ? ` · ${r.function_name}` : ''}</p>
                    </td>
                    {ROLES.map(([k, l]) => (
                      <td key={k} className="px-4 py-3 text-center">
                        <input type="radio" name={`cel-role-${r.employee_id}`} className="h-4 w-4 cursor-pointer accent-cyrixRed-600"
                          aria-label={`${l} for ${r.full_name}`} checked={r.role === k} disabled={save.isPending}
                          onChange={() => save.mutate({ ecode: r.ecode, role: k })} />
                      </td>
                    ))}
                    <td className="border-l border-ink-100 px-4 py-3 text-center">
                      <input type="checkbox" className="h-4 w-4 cursor-pointer accent-cyrixRed-600 disabled:cursor-not-allowed"
                        aria-label={`Admin for ${r.full_name}`} checked={r.admin} disabled={tick.isPending || r.admin_fixed}
                        title={r.admin_fixed ? 'Test login: always Admin' : undefined}
                        onChange={e => tick.mutate({ ecode: r.ecode, on: e.target.checked })} />
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {r.set
                        ? <button type="button" className="text-ink-500 underline-offset-2 hover:text-ink-900 hover:underline"
                            title={r.auto ? `Back to ${label(r.auto)}, from the organisation` : 'Back to automatic'}
                            onClick={() => save.mutate({ ecode: r.ecode, role: null })}>Set · Auto</button>
                        : <span className="text-ink-400">Auto</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-500">
                      {r.updated_at
                        ? <>{new Date(r.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                            {r.updated_by_name && <span className="block text-ink-400">by {r.updated_by_name}{r.updated_by_ecode ? ` (${r.updated_by_ecode})` : ''}</span>}</>
                        : <span className="text-ink-300">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
