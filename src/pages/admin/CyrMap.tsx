import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { PageLoader, Alert, Spinner } from '@/components/ui'

type Row = { cyr: string; employee_id: string; ecode: string; name: string; function_name: string | null;
  by_name: string | null; by_ecode: string | null; updated_at: string }
type Status = { map: number; tm: number; pm: number; unmapped: { cyr: string; n: number }[];
  last: Record<string, { at: string; rows: number; by: string }> }

type Sug = { employee_id: string; ecode: string; name: string; cyr: string; tickets: number; total: number; taken_ecode: string | null; taken_name: string | null }

const day = (s?: string) => (s ? new Date(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

/** KL engineers' CYR ID → E-code, for the automatic KPIs (the user, 15 Dec). */
export default function CyrMap() {
  const qc = useQueryClient()
  const list = useQuery({ queryKey: ['ka-cyr'], queryFn: async () => {
    const { data, error } = await supabase.rpc('ka_cyr_list'); if (error) throw error; return data as Row[] } })
  const status = useQuery({ queryKey: ['ka-status'], queryFn: async () => {
    const { data, error } = await supabase.rpc('ka_status'); if (error) throw error; return data as Status } })
  // From Travel ticket visits (0353, the user, 16 Dec): nothing is linked until Accept.
  const sug = useQuery({ queryKey: ['ka-cyr-suggest'], queryFn: async () => {
    const { data, error } = await supabase.rpc('ka_cyr_suggest'); if (error) throw error; return data as Sug[] } })
  const [ask, setAsk] = useState<{ s: Sug; skip: boolean } | null>(null)
  const [sugErr, setSugErr] = useState<{ id: string; msg: string } | null>(null)
  const decide = async (x: Sug, skip: boolean) => {
    setSugErr(null); setBusy(true)
    const { error } = skip
      ? await supabase.rpc('ka_cyr_skip_set', { p_employee: x.employee_id, p_cyr: x.cyr })
      : await supabase.rpc('ka_cyr_set', { p_cyr: x.cyr, p_ecode: x.ecode })
    setBusy(false); setAsk(null)
    if (error) { setSugErr({ id: x.employee_id, msg: error.message }); return }
    qc.invalidateQueries({ queryKey: ['ka-cyr'] }); qc.invalidateQueries({ queryKey: ['ka-status'] }); qc.invalidateQueries({ queryKey: ['ka-cyr-suggest'] })
  }
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'cyr' | 'name' | 'at'>('cyr')
  const [cyr, setCyr] = useState('')
  const [ecode, setEcode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    const r = (list.data ?? []).filter(x => !t || [x.cyr, x.ecode, x.name, x.function_name].some(v => v?.toLowerCase().includes(t)))
    const n = (c: string) => Number(c.replace(/\D/g, ''))
    return [...r].sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'at' ? b.updated_at.localeCompare(a.updated_at) : n(a.cyr) - n(b.cyr))
  }, [list.data, q, sort])

  const save = async (c: string, e: string) => {
    setErr(null); setBusy(true)
    const { error } = await supabase.rpc('ka_cyr_set', { p_cyr: c, p_ecode: e })
    setBusy(false)
    if (error) { setErr(error.message); return }
    setCyr(''); setEcode('')
    qc.invalidateQueries({ queryKey: ['ka-cyr'] }); qc.invalidateQueries({ queryKey: ['ka-status'] })
  }

  if (list.isLoading) return <PageLoader />
  if (list.error) return <Alert kind="error">{(list.error as Error).message}</Alert>
  const s = status.data

  return (
    <div className="space-y-4">
      {s && (
        <div className="grid grid-cols-3 gap-2 text-center">
          {[['CYR IDs', s.map, null], ['TM tickets', s.tm, s.last?.tm], ['PM rows', s.pm, s.last?.pm]].map(([l, n, u]) => (
            <div key={l as string} className="rounded-lg border border-ink-200 bg-surface p-2">
              <div className="text-lg font-semibold text-ink-900">{Number(n).toLocaleString()}</div>
              <div className="text-xs text-ink-500">{l as string}</div>
              {u && <div className="text-[11px] text-ink-400">{(u as { by: string }).by} · {day((u as { at: string }).at)}</div>}
            </div>
          ))}
        </div>
      )}

      {(sug.data?.length ?? 0) > 0 && (
        <div className="rounded-lg border border-sky-300 bg-sky-50 p-3">
          <div className="mb-2 text-sm font-medium text-sky-900">Suggested from Travel tickets ({sug.data!.length})</div>
          <div className="space-y-1.5">
            {sug.data!.map(x => (
              <div key={x.employee_id} className="rounded-lg border border-sky-200 bg-surface px-3 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-ink-900">{x.name} ({x.ecode}) → <b>{x.cyr}</b></div>
                    <div className="text-xs text-ink-500">
                      {x.tickets} of {x.total} tickets
                      {x.taken_ecode && <span className="font-medium text-amber-700"> · {x.cyr} is with {x.taken_name} ({x.taken_ecode})</span>}
                    </div>
                  </div>
                  {ask?.s.employee_id === x.employee_id ? (
                    <span className="flex items-center gap-2 text-xs">
                      <span className="text-ink-700">{ask.skip ? `Skip ${x.cyr} for ${x.name}?` : x.taken_ecode ? `Move ${x.cyr} to ${x.name}?` : `Link ${x.cyr} to ${x.name}?`}</span>
                      <button disabled={busy} onClick={() => decide(x, ask.skip)} className="btn-primary h-8 px-3 text-xs">{busy ? <Spinner /> : 'Yes'}</button>
                      <button onClick={() => setAsk(null)} className="btn-secondary h-8 px-3 text-xs">No</button>
                    </span>
                  ) : (
                    <span className="flex gap-2">
                      <button onClick={() => setAsk({ s: x, skip: false })} className="btn-primary h-8 px-3 text-xs">{x.taken_ecode ? 'Move here' : 'Accept'}</button>
                      <button onClick={() => setAsk({ s: x, skip: true })} className="btn-secondary h-8 px-3 text-xs">Skip</button>
                    </span>
                  )}
                </div>
                {sugErr?.id === x.employee_id && <p className="mt-1 text-xs text-red-600">{sugErr.msg}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {s && s.unmapped.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <div className="mb-2 text-sm font-medium text-amber-900">Not linked ({s.unmapped.length})</div>
          <div className="flex flex-wrap gap-1.5">
            {s.unmapped.map(u => (
              <button key={u.cyr} onClick={() => { setCyr(u.cyr); setEcode('') }}
                className="rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs text-amber-900 hover:bg-amber-100">
                {u.cyr} · {u.n}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <input value={cyr} onChange={e => setCyr(e.target.value.toUpperCase())} placeholder="CYR ID" className="input" />
        <input value={ecode} onChange={e => setEcode(e.target.value.toUpperCase())} placeholder="E-code" className="input" />
        <button disabled={busy || !cyr.trim()} onClick={() => save(cyr, ecode)} className="btn-primary">
          {busy ? <Spinner /> : 'Save'}
        </button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}

      <div className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" className="input flex-1" />
        <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} className="input w-auto">
          <option value="cyr">CYR ID</option>
          <option value="name">Name</option>
          <option value="at">Changed</option>
        </select>
      </div>

      <div className="space-y-1.5">
        {rows.map(r => (
          <div key={r.cyr} className="flex items-center gap-3 rounded-lg border border-ink-200 bg-surface px-3 py-2">
            <div className="w-16 shrink-0 text-sm font-semibold text-ink-900">{r.cyr}</div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm text-ink-900">{r.name} ({r.ecode})</div>
              <div className="truncate text-xs text-ink-500">
                {r.by_name ? `${r.by_name} (${r.by_ecode}) · ${day(r.updated_at)}` : day(r.updated_at)}
              </div>
            </div>
            <button onClick={() => { setCyr(r.cyr); setEcode(r.ecode) }} className="text-xs font-medium text-brand-600">Change</button>
          </div>
        ))}
      </div>
    </div>
  )
}
