/**
 * speak-up-mail — tells the ombudsperson's mailbox that a Speak Up case is waiting (KPI 0343).
 *
 * Called by the portal's /api/speak-up after a case is stored, with the relay secret in x-relay-key.
 * speakup_notify_to() checks that secret and answers the mailbox, so this function holds no copy of it.
 *
 * The email says only that a case is waiting and links to the inbox: no case number, no content, nothing
 * about the sender. Logs nothing but the failure class. Deployed with verify_jwt = false (the caller is the
 * relay, not a signed-in user); the relay secret is the gate.
 */
import { createClient } from 'npm:@supabase/supabase-js@2'
import { sendMail } from '../_shared/mail.ts'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async req => {
  if (req.method !== 'POST') return json(405, { ok: false })
  const relay = req.headers.get('x-relay-key') ?? ''
  if (!relay) return json(401, { ok: false })
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const { data: to, error } = await db.rpc('speakup_notify_to', { p_relay: relay })
  if (error) return json(401, { ok: false })
  if (!to || typeof to !== 'string') return json(200, { ok: false, reason: 'no_mailbox' })
  const origin = Deno.env.get('SPEAKUP_INBOX_ORIGIN')?.trim() || 'https://app.cyrix.in'
  const link = `${origin}/ombuds`
  try {
    await sendMail(db, {
      to: [to],
      subject: 'A new Speak Up case is waiting',
      text: `A new case is waiting in the Speak Up inbox: ${link}`,
      html: `<p>A new case is waiting in the Speak Up inbox.</p><p><a href="${link}">Open the inbox</a></p>`,
    })
    return json(200, { ok: true })
  } catch (e) {
    console.error('speak-up-mail: send failed', (e as Error)?.name ?? 'Error')
    return json(502, { ok: false })
  }
})
