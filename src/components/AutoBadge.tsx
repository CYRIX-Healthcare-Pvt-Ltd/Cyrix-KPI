import { useState } from 'react'
import { Bot } from 'lucide-react'
import Dialog from '@/components/Dialog'
import type { KaFill } from '@/lib/queries'

const pct = (v: unknown) => (v == null ? '—' : `${Number(v).toFixed(1)}%`)
const num = (v: unknown) => (v == null ? '—' : Number(v).toLocaleString('en-IN'))
const when = (v: unknown) => (typeof v === 'string'
  ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
  : '—')

const TITLE: Record<string, string> = {
  ftfr: 'FTFR', pi: 'Without PI', repeat: 'Repeat calls', productivity: 'TM + PM',
}

/**
 * The robot and AUTO beside an automatic KPI (KL automation, 16 Dec): a press shows how the figure was reached, from
 * the month's TM and PM rows, so nobody has to take the number on trust.
 */
export default function AutoBadge({ ka, itemId }: { ka: KaFill | undefined; itemId: string }) {
  const [open, setOpen] = useState(false)
  const src = ka?.items?.[itemId]
  if (!src) return null
  const f = ka?.figures ?? {}
  const cyrs = Array.isArray(f.cyrs) ? (f.cyrs as string[]) : []

  const rows: Array<[string, string, boolean?]> =
    src === 'ftfr' ? [['Calls logged', num(f.logged)], ['Closed same or next day', num(f.ftfr_n)], ['FTFR', pct(f.ftfr), true]]
    : src === 'pi' ? [['Calls logged', num(f.logged)], ['Closed without PI', num(f.nopi_n)], ['Without PI', pct(f.pi), true]]
    : src === 'repeat' ? [['Called again within 30 days', num(f.repeat), true]]
    : [['TM calls resolved', num(f.tm_resolved)], ['PM done', num(f.pm)], ['Total', num(f.productivity), true]]

  const rule =
    src === 'ftfr' ? 'Sunday is skipped. Calls still open count as not closed.'
    : src === 'pi' ? 'Indent = No in TM-KL.'
    : src === 'repeat' ? 'Same barcode again within 30 days, counted to whoever had the earlier call.'
    : 'TM by resolved date, PM by upload date.'

  return (
    <>
      <button type="button" onClick={e => { e.preventDefault(); setOpen(true) }}
        className="inline-flex items-center gap-1 align-[-2px]" aria-label={`How ${TITLE[src]} is worked out`}>
        <Bot className="ka-bot h-3.5 w-3.5" aria-hidden /> <span className="ka-auto">AUTO</span>
      </button>
      {open && (
        <Dialog title={TITLE[src]} icon={<Bot className="ka-bot h-5 w-5" />} onClose={() => setOpen(false)}>
          <div className="space-y-3 text-sm normal-case tracking-normal">
            {cyrs.length === 0 ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">No CYR ID linked. Ask your manager to add it in Auto KPIs.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {cyrs.map(c => <span key={c} className="rounded-full bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">{c}</span>)}
                </div>
                <div className="divide-y divide-ink-100 rounded-lg border border-ink-200">
                  {rows.map(([k, v, strong]) => (
                    <div key={k} className="flex items-center justify-between px-3 py-2">
                      <span className={strong ? 'font-semibold text-ink-900' : 'text-ink-600'}>{k}</span>
                      <span className={strong ? 'text-base font-bold text-ink-900' : 'font-medium text-ink-900'}>{v}</span>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-ink-500">{rule}</p>
              </>
            )}
            <p className="text-xs text-ink-400">TM {when(f.tm_at)} · PM {when(f.pm_at)}</p>
          </div>
        </Dialog>
      )}
    </>
  )
}
