import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendMail } from '../_shared/mail.ts'

/**
 * Revive Lab's mail when its engineer ends a repair (Revive Lab rl_0076; the user, 7 Dec 2026): repaired, not
 * repairable or customer denied service. To the field engineer who sent it; copies to the field engineer's managers
 * up to the BEMMP head. No Revive Lab staff (9 Dec).
 *
 * Called by the ending itself (pg_net) and by pg_cron every five minutes, with the push key. Each ending is claimed
 * first, so it goes once; sends are two seconds apart. A failed send is written on the row, not tried again.
 *
 * Deploy:  supabase functions deploy revive-mail --no-verify-jwt
 */

type Person = { name: string; ecode: string; email: string | null }
type Row = {
  event_id: number; action: 'repaired' | 'not_repairable' | 'customer_denied'; note: string | null; at: string
  code: string; ticket_id: string; source_ticket_no: string | null; spare: string | null
  equipment: string | null; make: string | null; model: string | null; barcode: string | null
  items: Array<{ kind: string; name: string }> | null
  facility: string | null; district: string | null; state: string | null; issue: string | null; proposal: string | null
  created_at: string; accepted_at: string | null; lab: string; engineer: Person | null
  people: { stakeholder: Person | null; coordinator: Person | null; lab_managers: Person[]; line: Person[] }
}

const APP = Deno.env.get('APP_BASE_URL') ?? 'https://app.cyrix.in'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })
const dur = (a: string, b: string) => {
  const m = Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60000))
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d ? `${d} d ${h} h` : h ? `${h} h ${m % 60} m` : `${m} m`
}
const real = (s: string | null | undefined) => (s && !/^n\/?a$/i.test(s.trim()) ? s.trim() : '')
const who = (p: Person) => `${p.name} (${p.ecode})`

export function recipients(r: Row) {
  const clean = (s: string | null | undefined) => (s ?? '').trim().toLowerCase() || null
  const to = [clean(r.people.stakeholder?.email)].filter((x): x is string => !!x)
  // The user, 9 Dec: no Revive Lab staff (coordinator, managers); only the field engineer's line up to the project head.
  const copies = [...r.people.line].filter((p): p is Person => !!p)
  const cc = [...new Set(copies.map(p => clean(p.email)).filter((x): x is string => !!x && !to.includes(x)))]
  return to.length ? { to, cc } : { to: cc.slice(0, 1), cc: cc.slice(1) }
}

export function words(r: Row, app = APP) {
  // A whole machine is named by itself; a spare or accessory by its own name, with the machine it came from beside it.
  const items = (r.items ?? []).filter(i => i.name?.trim())
  const machine = items.some(i => i.kind === 'full_machine') || (!items.length && !r.spare)
  const parts = items.filter(i => i.kind !== 'full_machine').map(i => i.name.trim())
  const what = machine ? (r.equipment || r.spare || 'equipment')
    : parts.length > 1 ? `${parts[0]} and ${parts.length - 1} more` : (parts[0] || r.spare || 'spare')
  const where = [r.facility, r.district].filter(Boolean).join(', ')
  const PROPOSAL: Record<string, string> = { scrap: 'proposed scrap', oem: 'to be sent to the OEM', return: 'to be sent back to you' }
  const head = r.action === 'repaired' ? `${r.code} is repaired`
    : r.action === 'not_repairable' ? `${r.code} cannot be repaired` : `${r.code}: customer denied service`
  const subject = r.action === 'repaired' ? `${r.code} repaired · ${what}${r.facility ? ' · ' + r.facility : ''}`
    : r.action === 'not_repairable' ? `${r.code} not repairable · ${what}${r.proposal ? ' · ' + PROPOSAL[r.proposal] : ''}`
    : `${r.code} customer denied service · ${what}`
  const lead = r.action === 'repaired'
    ? `Your ${what}${where ? ` from ${where}` : ''} has been repaired at ${r.lab}. The coordinator will send it back to you.`
    : r.action === 'not_repairable'
    ? `Your ${what}${where ? ` from ${where}` : ''} cannot be repaired at ${r.lab}${r.proposal ? `: ${PROPOSAL[r.proposal]}` : ''}. A Revive Lab manager will approve it before it moves.`
    : `The repair of your ${what}${where ? ` from ${where}` : ''} was stopped at ${r.lab}: the customer denied service. The coordinator will send it back to you.`
  const lines: Array<[string, string]> = [
    ['Ticket', [r.code, real(r.source_ticket_no) && `ticket ${real(r.source_ticket_no)}`].filter(Boolean).join(' · ')],
    ...(!machine ? [[parts.length > 1 ? 'Spares and accessories' : items.find(i => i.kind === 'accessory') ? 'Accessory' : 'Spare', parts.join(', ') || r.spare || ''] as [string, string]] : []),
    [machine ? 'Equipment' : 'From equipment', [real(r.equipment), real(r.make), real(r.model), real(r.barcode) && `barcode ${real(r.barcode)}`].filter(Boolean).join(' · ')],
    ['Hospital', [r.facility, r.district, r.state].filter(Boolean).join(', ')],
    ['Issue reported', r.issue ?? ''],
    [r.action === 'repaired' ? 'Action taken' : r.action === 'not_repairable' ? 'Why it cannot be repaired' : 'What the customer said', r.note ?? ''],
    [r.action === 'repaired' ? 'Repaired by' : 'Engineer', `${r.engineer ? who(r.engineer) + ' · ' : ''}${when(r.at)}`],
    ['Raised → now', `${dur(r.created_at, r.at)} (raised ${dayOf(r.created_at)})`],
    ...(r.accepted_at ? [['Accepted → now', dur(r.accepted_at, r.at)] as [string, string]] : []),
  ].filter(([, v]) => v) as Array<[string, string]>
  const link = `${app}/revive/tickets/${r.ticket_id}`
  const badge = r.action === 'repaired' ? ['Repaired', '#EAF3DE', '#27500A'] : r.action === 'not_repairable' ? ['Not repairable', '#FCEBEB', '#791F1F'] : ['Customer denied', '#FAEEDA', '#633806']
  const first = r.people.stakeholder?.name.split(' ')[0] ?? 'all'
  const row = ([k, v]: [string, string]) =>
    `<tr><td style="background:#F1EFE8;color:#5F5E5A;padding:7px 10px;width:38%;font-size:13px;vertical-align:top">${esc(k)}</td><td style="padding:7px 10px;font-size:13px;vertical-align:top">${esc(v)}</td></tr>`
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#F1EFE8;font-family:Segoe UI,Arial,sans-serif;color:#2C2C2A">
<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #D3D1C7;border-radius:12px;overflow:hidden">
  <div style="background:#0B0D10;color:#ffffff;padding:16px 20px;border-bottom:3px solid #DA251D">
    <span style="float:right;background:${badge[1]};color:${badge[2]};border-radius:999px;padding:3px 10px;font-size:12px;font-weight:600">${badge[0]}</span>
    <div style="font-size:12px;color:#D3D1C7">Revive Lab · ${esc(r.lab)}</div>
    <div style="font-size:20px;font-weight:600;margin-top:2px">${esc(head)}</div>
  </div>
  <div style="padding:20px">
    <p style="margin:0 0 10px;font-size:15px">Dear ${esc(first)},</p>
    <p style="margin:0 0 16px;font-size:15px;color:#444441">${esc(lead)}</p>
    <table style="width:100%;border-collapse:separate;border-spacing:0 3px;margin-bottom:18px">${lines.map(row).join('')}</table>
    <a href="${link}" style="display:inline-block;background:#DA251D;color:#ffffff;text-decoration:none;border-radius:8px;padding:10px 18px;font-size:14px;font-weight:600">Open ${esc(r.code)}</a>
  </div>
  <div style="padding:10px 20px;border-top:1px solid #D3D1C7;font-size:12px;color:#888780">Sent by Revive Lab, app.cyrix.in/revive</div>
</div></body></html>`
  const text = [`Dear ${first},`, '', lead, '', ...lines.map(([k, v]) => `${k}: ${v}`), '', link].join('\n')
  return { subject, text, html }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (req.headers.get('x-push-key') !== Deno.env.get('PUSH_REMINDER_KEY')) return json({ error: 'Not allowed' }, 403)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await db.rpc('revive_end_mail_claim', { p_limit: 20 })
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as Row[]
  let sent = 0, failed = 0
  for (const [i, r] of rows.entries()) {
    const { to, cc } = recipients(r)
    if (!to.length) { failed++; await db.rpc('revive_end_mail_failed', { p_event: r.event_id, p_error: 'No work email for anyone on the ticket' }); continue }
    if (i > 0) await new Promise(res => setTimeout(res, 2000))
    try { await sendMail(db as never, { to, cc, ...words(r) }); sent++ }
    catch (e) { failed++; await db.rpc('revive_end_mail_failed', { p_event: r.event_id, p_error: (e as Error).message }) }
  }
  return json({ claimed: rows.length, sent, failed })
})
