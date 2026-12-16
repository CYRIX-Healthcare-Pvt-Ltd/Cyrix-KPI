import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { PageLoader, Alert } from '@/components/ui'

type Person = { id: string; ecode: string; name: string; cyrs: string[]; template: string | null
  items: { id: string; kra: string; auto: string | null; tpl?: boolean }[] }
type Template = { id: string; name: string; people: number; items: { id: string; kra: string; auto: string | null }[] }

const SOURCES = [
  { v: '', label: 'Typed' },
  { v: 'ftfr', label: 'Auto · FTFR' },
  { v: 'pi', label: 'Auto · Without PI' },
  { v: 'repeat', label: 'Auto · Repeat calls' },
  { v: 'productivity', label: 'Auto · TM + PM' },
]

/** KL automatic KPIs (the user, 15 Dec): CYR IDs and which KPI is automatic, per person. SW Admin, manager, KL project head. */
export default function AutoKpi() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['ka-people'], queryFn: async () => {
    const { data, error } = await supabase.rpc('ka_people'); if (error) throw error; return (data ?? []) as Person[] } })
  // The manager's own team templates: Auto set here reaches everybody on it and every new joiner (0352).
  const tpls = useQuery({ queryKey: ['ka-templates'], queryFn: async () => {
    const { data, error } = await supabase.rpc('ka_my_templates'); if (error) throw error; return (data ?? []) as Template[] } })
  const [q, setQ] = useState('')
  const [only, setOnly] = useState<'all' | 'nocyr' | 'auto'>('all')
  const [err, setErr] = useState<{ at: string; text: string } | null>(null)
  const [cyrIn, setCyrIn] = useState<Record<string, string>>({})

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (data ?? []).filter(p => (!t || [p.name, p.ecode, ...p.cyrs].some(v => v.toLowerCase().includes(t)))
      && (only === 'all' || (only === 'nocyr' ? p.cyrs.length === 0 : p.items.some(i => i.auto))))
  }, [data, q, only])

  const run = async (at: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    setErr(null)
    const { error } = await fn()
    if (error) { setErr({ at, text: error.message }); return }
    qc.invalidateQueries({ queryKey: ['ka-people'] }); qc.invalidateQueries({ queryKey: ['ka-cyr'] }); qc.invalidateQueries({ queryKey: ['ka-templates'] })
  }

  if (isLoading) return <PageLoader />
  if (error) return <Alert kind="error">{(error as Error).message}</Alert>

  return (
    <div className="space-y-3">
      {(tpls.data ?? []).length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-500">My team templates</div>
          {(tpls.data ?? []).map(t => (
            <div key={t.id} className="space-y-2 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink-900">{t.name}</span>
                <span className="text-xs text-ink-500">{t.people} {t.people === 1 ? 'person' : 'people'}</span>
              </div>
              {t.items.map(i => (
                <div key={i.id} className="grid grid-cols-[1fr_auto] items-center gap-2">
                  <span className="truncate text-sm text-ink-700">{i.kra}</span>
                  <select value={i.auto ?? ''} className="input w-auto text-sm"
                    onChange={e => run(t.id, () => supabase.rpc('ka_set_template_auto', { p_item: i.id, p_source: e.target.value }))}>
                    {SOURCES.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
                  </select>
                </div>
              ))}
              {err?.at === t.id && <p className="text-xs text-red-600">{err.text}</p>}
            </div>
          ))}
          <div className="pt-1 text-xs font-semibold uppercase tracking-wide text-ink-500">People</div>
        </div>
      )}
      <div className="flex gap-2">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, E-code, CYR ID" className="input flex-1" />
        <select value={only} onChange={e => setOnly(e.target.value as typeof only)} className="input w-auto">
          <option value="all">All</option>
          <option value="nocyr">No CYR ID</option>
          <option value="auto">Has auto KPI</option>
        </select>
      </div>
      <div className="text-xs text-ink-500">{rows.length} people</div>

      {rows.map(p => (
        <div key={p.id} className="space-y-2 rounded-lg border border-ink-200 bg-surface p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-sm font-semibold text-ink-900">{p.name} ({p.ecode})</span>
            {p.template && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs text-violet-800">{p.template}</span>}
            {p.cyrs.map(c => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full bg-ink-100 px-2 py-0.5 text-xs text-ink-700">
                {c}
                <button aria-label={`Remove ${c}`} onClick={() => run(p.id, () => supabase.rpc('ka_cyr_set', { p_cyr: c, p_ecode: '' }))}
                  className="text-ink-400 hover:text-red-600">×</button>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <input value={cyrIn[p.id] ?? ''} onChange={e => setCyrIn({ ...cyrIn, [p.id]: e.target.value.toUpperCase() })}
              placeholder="Add CYR ID" className="input" />
            <button className="btn-secondary" disabled={!(cyrIn[p.id] ?? '').trim()}
              onClick={() => run(p.id, () => supabase.rpc('ka_cyr_set', { p_cyr: cyrIn[p.id], p_ecode: p.ecode })).then(() => setCyrIn({ ...cyrIn, [p.id]: '' }))}>
              Add
            </button>
          </div>
          {p.items.length > 0 && (
            <div className="space-y-1.5">
              {p.items.map(i => (
                <div key={i.id} className="grid grid-cols-[1fr_auto] items-center gap-2">
                  <span className="truncate text-sm text-ink-700">{i.kra}</span>
                  <select value={i.auto ?? ''} className="input w-auto text-sm" disabled={i.tpl} title={i.tpl ? 'Set on the team template' : undefined}
                    onChange={e => run(p.id, () => supabase.rpc('ka_set_auto', { p_item: i.id, p_source: e.target.value }))}>
                    {SOURCES.map(s => <option key={s.v} value={s.v}>{s.label}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
          {err?.at === p.id && <p className="text-xs text-red-600">{err.text}</p>}
        </div>
      ))}
    </div>
  )
}
