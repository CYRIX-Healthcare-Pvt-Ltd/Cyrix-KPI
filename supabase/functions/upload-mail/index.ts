import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendMail } from '../_shared/mail.ts'
import { LOGO_WHITE_PNG } from '../qt-mail/logo.ts'

/**
 * Digest Upload mails (KPI 0346; the user, 14 Dec): to everybody a post was sent to who has not uploaded yet.
 * The first press is the request, each later press "Reminder n". The directors E1, E2, E3 are never in the list.
 *
 * pg_cron calls this every minute while mails wait (digest_upload_mail_call, push key). Each call claims 20 and sends
 * them a second apart, one batch at a time (0347): Microsoft 365 takes about 30 a minute from one mailbox, so 1,200
 * mails take about an hour.
 * Anybody who uploads in the meantime is skipped by the claim.
 *
 * Deploy:  supabase functions deploy upload-mail --no-verify-jwt
 * Secrets: PUSH_REMINDER_KEY (as push), and the mail ones in _shared/mail.ts.
 */

const APP = Deno.env.get('APP_BASE_URL') ?? 'https://app.cyrix.in'
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const DESK: Record<string, [string, string]> = {
  hr: ['Human Resources', 'HR Department'], it: ['IT', 'IT Department'], mkt: ['Marketing', 'Marketing Department'],
  mgmt: ['Management', 'Management'], sw: ['Software', 'Software Team'],
}

type Row = { id: string; email: string | null; first_name: string; seq: number; post_id: string; title: string; closes_at: string; posted_as: string }

const ist = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000)
function lastDate(iso: string) {
  const d = ist(iso)
  const day = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^(\w+) /, '$1, ')
  let h = d.getUTCHours(); const m = d.getUTCMinutes(); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12
  return `${day}, ${h}:${String(m).padStart(2, '0')} ${ap}`
}
const shortDate = (iso: string) => ist(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** Whole days from today (India) to the last date. */
function daysLeft(iso: string) {
  const now = ist(new Date().toISOString()); const end = ist(iso)
  return Math.round((Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / 86_400_000)
}

function words(r: Row) {
  const [deskTop, deskSign] = DESK[r.posted_as] ?? DESK.hr
  const t = esc(r.title)
  // Opens the post itself on the portal home, upload box and all (?post=, as a device notification does).
  const link = `${APP}/?post=${r.post_id}`
  const left = daysLeft(r.closes_at)
  const leftWord = left <= 0 ? 'Last day today' : left === 1 ? '1 day left' : `${left} days left`
  const reminder = r.seq > 0
  const subject = `${reminder ? `Reminder ${r.seq}: ` : ''}Upload your ${r.title} by ${shortDate(r.closes_at)}`
  const lead = reminder
    ? `Your <b>${t}</b> is not yet uploaded. Please upload it on the Cyrix portal on or before the last date below.`
    : `You are requested to upload your filled and scanned <b>${t}</b> on the Cyrix portal on or before the last date below.`
  const k = 'padding:8px 12px;background:#f3f4f6;border:1px solid #e5e7eb;width:38%;color:#555'
  const v = 'padding:8px 12px;border:1px solid #e5e7eb'
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#eeeeee;font-family:Arial,Helvetica,sans-serif;color:#222">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb">
  <div style="background:#0b0b0b;padding:14px 28px"><table style="width:100%;border-collapse:collapse"><tr>
    <td><img src="cid:cyrixlogo" alt="Cyrix" width="104" height="40" style="display:block;border:0"></td>
    <td style="text-align:right;color:#d1d5db;font-size:12px">${esc(deskTop)}</td></tr></table></div>
  <div style="height:3px;background:#dc2626"></div>
  ${reminder ? `<div style="background:#fef2f2;color:#991b1b;font-size:13px;font-weight:700;padding:9px 28px;border-bottom:1px solid #fecaca">Reminder ${r.seq} · ${leftWord}</div>` : ''}
  <div style="padding:24px 28px;font-size:14px;line-height:1.65">
    <p style="margin:0 0 12px">Dear ${esc(r.first_name || 'colleague')},</p>
    <p style="margin:0 0 16px">${lead}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px">
      <tr><td style="${k}">Document</td><td style="${v}">${t}</td></tr>
      <tr><td style="${k}">Last date</td><td style="${v}${reminder ? ';color:#b91c1c;font-weight:700' : ''}">${lastDate(r.closes_at)}</td></tr>
      <tr><td style="${k}">File type</td><td style="${v}">PDF or photo (JPG, PNG), up to 10 MB</td></tr>
    </table>
    <p style="margin:0 0 6px"><b>How to upload</b></p>
    <ol style="margin:0 0 18px;padding-left:20px">
      <li>Press <b>Upload now</b> below, or open <a href="${link}" style="color:#dc2626">app.cyrix.in</a>, and sign in.</li>
      <li>The post <b>${t}</b> opens with its upload box.</li>
      <li>Choose your file, check it, and press <b>Send</b>.</li></ol>
    <div style="margin-bottom:20px"><a href="${link}" style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;padding:10px 22px;border-radius:4px;font-weight:700;font-size:14px">Upload now</a></div>
    ${reminder ? '<p style="margin:0 0 4px;font-size:13px;color:#555">If you have already uploaded it, please ignore this mail.</p>' : ''}
    <p style="margin:12px 0 0">Regards,<br><b>${esc(deskSign)}</b><br>Cyrix Healthcare</p>
  </div>
  <div style="background:#f3f4f6;padding:12px 28px;font-size:11px;color:#6b7280;border-top:1px solid #e5e7eb">This is an automated mail from the Cyrix portal. Please do not reply. For questions, contact the ${esc(deskSign.replace(/ Department$/, ''))} desk on app.cyrix.in.</div>
</div></body></html>`
  const text = [`Dear ${r.first_name || 'colleague'},`, '', lead.replace(/<[^>]+>/g, ''), '', `Document: ${r.title}`, `Last date: ${lastDate(r.closes_at)}`,
    'File type: PDF or photo (JPG, PNG), up to 10 MB', '', `Upload: ${link}`, '', 'Regards,', deskSign, 'Cyrix Healthcare'].join('\n')
  return { subject, html, text }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (req.headers.get('x-push-key') !== Deno.env.get('PUSH_REMINDER_KEY')) return json({ error: 'Not allowed' }, 403)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // A sample of the request and Reminder 1 to one company address, for the latest live upload post (the user, 14 Dec:
  // "send sample mail to ..."). Push key only, like everything here.
  const body = await req.json().catch(() => ({})) as { sample?: string }
  if (body.sample) {
    if (!/^[^@\s]+@cyrix\.in$/i.test(body.sample)) return json({ error: 'Company address only' }, 400)
    const { data: p } = await db.from('digest_posts').select('id, title, closes_at, posted_as').eq('kind', 'upload').not('published_at', 'is', null)
      .is('deleted_at', null).order('published_at', { ascending: false }).limit(1).maybeSingle()
    if (!p) return json({ error: 'No live upload post' }, 404)
    const { data: who } = await db.from('employees').select('full_name').ilike('work_email', body.sample).limit(1).maybeSingle()
    const first = String(who?.full_name ?? '').split(' ')[0]
    const out: string[] = []
    for (const seq of [0, 1]) {
      const r: Row = { id: '', email: body.sample, first_name: first, seq, post_id: p.id, title: p.title, closes_at: p.closes_at, posted_as: p.posted_as }
      const w = words(r)
      await sendMail(db as never, { to: [body.sample], ...w, subject: `[Sample] ${w.subject}`, attachments: [{ name: 'cyrix-logo.png', type: 'image/png', base64: LOGO_WHITE_PNG, cid: 'cyrixlogo' }] })
      out.push(w.subject)
      await new Promise(res => setTimeout(res, 2000))
    }
    return json({ sample: out })
  }

  const { data, error } = await db.rpc('digest_upload_mail_claim', { p_limit: 20 })
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as Row[]
  let sent = 0, failed = 0, noAddress = 0
  for (const [i, r] of rows.entries()) {
    if (!r.email) { noAddress++; await db.rpc('digest_upload_mail_done', { p_id: r.id, p_error: 'No work email on the employee record' }); continue }
    try {
      await sendMail(db as never, { to: [r.email], ...words(r), attachments: [{ name: 'cyrix-logo.png', type: 'image/png', base64: LOGO_WHITE_PNG, cid: 'cyrixlogo' }] })
      await db.rpc('digest_upload_mail_done', { p_id: r.id, p_error: null })
      sent++
    } catch (e) {
      failed++
      await db.rpc('digest_upload_mail_done', { p_id: r.id, p_error: (e as Error).message.slice(0, 300) })
    }
    if (i < rows.length - 1) await new Promise(res => setTimeout(res, 1000))
  }
  return json({ claimed: rows.length, sent, failed, noAddress })
})
