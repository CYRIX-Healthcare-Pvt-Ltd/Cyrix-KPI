import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

/**
 * Notifications on the phone and the desktop (0154).
 *
 *   { action: 'send', target, title, body }   HR Admin or SW Admin, signed in:
 *       a message to everyone, one person, a manager and everyone under
 *       them, a function or a department.
 *   { action: 'bell' }        every 5 minutes, from pg_cron: whatever has
 *       come into somebody's bell since it was last looked at; and Revive
 *       Lab tickets newly waiting on them, or raised in their team (0160).
 *   { action: 'reminders' }   09:30 IST, from pg_cron: on the 1st, last month
 *       is open (0155); and the last-day reminder, from three days before,
 *       once a day, the same message.
 *
 * The timer calls carry x-push-key (the vault's push_reminder_key, the same
 * as this function's PUSH_REMINDER_KEY). A send carries the person's own
 * sign-in, and the database decides whether they may (push_audience).
 *
 * A device that has gone (404 / 410 from its push service) is removed.
 *
 * Deploy:  supabase functions deploy push --no-verify-jwt
 * Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_REMINDER_KEY
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-push-key',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = () => createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

webpush.setVapidDetails('https://app.cyrix.in', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)

type Payload = { title: string; body: string; url: string; tag?: string; image?: string }
type Tally = { people: number; devices: number; delivered: number; failed: number }

/** Every device of these people, sent the same payload, twenty at a time. */
/**
 * Every active employee's id. The API hands back at most 1,000 rows a request, and there
 * are more people than that (the user, 12 Oct: a Digest post's "everyone" stopped at 1,000),
 * so it is read a thousand at a time.
 */
async function everyone(db: ReturnType<typeof admin>): Promise<string[]> {
  const out: string[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('employees').select('id').eq('is_active', true).order('id').range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as Array<{ id: string }>).map(r => r.id))
    if (!data || data.length < 1000) return out
  }
}

/**
 * Every active person's device, each with words carrying their own first name (the user, 15 Oct:
 * "hey Kevin, today is the townhall meeting"). Names and devices are read in pages past 1,000.
 */
// `only`: a Digest post sent to chosen people (0242) reaches them alone.
async function deliverNamed(db: ReturnType<typeof admin>, make: (first: string) => Payload, only?: string[] | null): Promise<Tally> {
  const keep = only ? new Set(only) : null
  const first = new Map<string, string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('employees').select('id, full_name').eq('is_active', true).order('id').range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const e of (data ?? []) as Array<{ id: string; full_name: string | null }>) {
      const w = (e.full_name ?? '').trim().split(/\s+/)[0] ?? ''
      if (!keep || keep.has(e.id)) first.set(e.id, w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '')
    }
    if (!data || data.length < 1000) break
  }
  const subs: Array<{ id: string; employee_id: string; endpoint: string; p256dh: string; auth: string }> = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('push_subscriptions').select('id, employee_id, endpoint, p256dh, auth').order('id').range(from, from + 999)
    if (error) throw new Error(error.message)
    subs.push(...((data ?? []) as typeof subs).filter(s => first.has(s.employee_id)))
    if (!data || data.length < 1000) break
  }
  const tally: Tally = { people: first.size, devices: subs.length, delivered: 0, failed: 0 }
  const gone: string[] = [], ok: string[] = []
  for (let i = 0; i < subs.length; i += 20) {
    await Promise.all(subs.slice(i, i + 20).map(async s => {
      const p = make(first.get(s.employee_id) ?? '')
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(p),
          { TTL: 12 * 3600, urgency: 'high', topic: p.tag?.slice(0, 32) })
        ok.push(s.id); tally.delivered++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) gone.push(s.id)
        tally.failed++
      }
    }))
  }
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone)
  if (ok.length) await db.from('push_subscriptions').update({ last_sent_at: new Date().toISOString(), failures: 0 }).in('id', ok)
  return tally
}

/** The two meeting reminders' words, in one place. */
const hi = (first: string) => (first ? `Hi ${first}, ` : 'Hi, ')
const meetAt = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).toUpperCase()
const morningWords = (m: { id: string; title: string; meet_at: string; meet_place: string | null }) => (first: string): Payload => ({
  title: 'Today · ' + m.title,
  body: `${hi(first)}today is the ${m.title} at ${meetAt(m.meet_at)}${m.meet_place ? ' on ' + m.meet_place : ''}. Please do join.`,
  url: '/?post=' + m.id, tag: 'digest-' + m.id,
})
const joinWords = (m: { id: string; title: string; meet_at: string; meet_place: string | null }) => (first: string): Payload => ({
  title: 'Join now · ' + m.title,
  body: `${hi(first)}the meeting starts at ${meetAt(m.meet_at)}. Join is open now, tap to join.`,
  url: '/?post=' + m.id, tag: 'digest-' + m.id,
})

/*
  Travel Expense (te_0027): a claim's messages — sent back, an amount changed — already in the bell of
  the people they are for, to their phones and computers, opening the claim. Each is taken once, by
  whoever marks it first: the app right after the step, or the 5-minute round if that missed it.
  Ops alerts (0229) ride the same round: an app down or back up, already in the Ops admins' bells.
  A new module or BEMMP project (0232) waits in the bell the same way, for the round only.
*/
async function sendQueued(db: ReturnType<typeof admin>, kinds: string[], by?: string): Promise<Tally> {
  const total: Tally = { people: 0, devices: 0, delivered: 0, failed: 0 }
  let q = db.from('push_messages').select('id, kind, title, body, url, image').in('kind', kinds).is('devices', null)
    .gt('created_at', new Date(Date.now() - 86_400_000).toISOString()).order('created_at').limit(200)
  if (by) q = q.eq('sent_by', by)
  const { data } = await q
  for (const m of (data ?? []) as Array<{ id: string; kind: string; title: string; body: string; url: string; image: string | null }>) {
    const { data: took } = await db.from('push_messages').update({ devices: 0 }).eq('id', m.id).is('devices', null).select('id')
    if (!took?.length) continue
    const { data: to } = await db.from('push_inbox').select('employee_id').eq('message_id', m.id)
    const ids = ((to ?? []) as Array<{ employee_id: string }>).map(x => x.employee_id)
    const t = await deliver(db, ids, { title: m.title, body: m.body, url: m.url, tag: m.kind + '-' + m.id, ...(m.image ? { image: m.image } : {}) })
    await db.from('push_messages').update(t).eq('id', m.id)
    total.people += t.people; total.devices += t.devices; total.delivered += t.delivered; total.failed += t.failed
  }
  return total
}

async function deliver(db: ReturnType<typeof admin>, ids: string[], p: Payload): Promise<Tally> {
  const tally: Tally = { people: ids.length, devices: 0, delivered: 0, failed: 0 }
  const subs: Array<{ id: string; endpoint: string; p256dh: string; auth: string }> = []
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await db.from('push_subscriptions')
      .select('id, endpoint, p256dh, auth').in('employee_id', ids.slice(i, i + 300))
    if (error) throw error
    subs.push(...(data ?? []))
  }
  tally.devices = subs.length
  const gone: string[] = [], ok: string[] = []
  const body = JSON.stringify(p)
  for (let i = 0; i < subs.length; i += 20) {
    await Promise.all(subs.slice(i, i + 20).map(async s => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body,
          { TTL: 24 * 3600, urgency: 'normal', topic: p.tag?.slice(0, 32) })
        ok.push(s.id); tally.delivered++
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) gone.push(s.id)
        tally.failed++
      }
    }))
  }
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone)
  if (ok.length) await db.from('push_subscriptions').update({ last_sent_at: new Date().toISOString(), failures: 0 }).in('id', ok)
  return tally
}

/** The bell's own words (src/components/Notifications.tsx). If one changes, change both. */
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const BELL: Record<string, { title: (n: number) => string; body: string; href: string }> = {
  approvals: { title: n => `${plural(n, 'KPI')} waiting for your approval`, body: 'Nobody can start a monthly assessment until their KPI is approved.', href: '/approvals' },
  scoring: { title: n => `${plural(n, 'month')} waiting for your score`, body: 'Your team have sent theirs in. The manager score is yours to enter.', href: '/team' },
  score_query: { title: n => `${plural(n, 'query', 'queries')} about your scoring`, body: 'A team member has asked about rows you scored. The month stays open until you reply.', href: '/queries' },
  records_manager: { title: n => `${plural(n, 'record request')} for you`, body: 'A deletion or a KPI revision needs your decision before it reaches HR.', href: '/deletions' },
  records_hr: { title: n => `${plural(n, 'record request')} at HR`, body: 'The reporting manager has approved these. They are waiting on you.', href: '/deletions' },
  leavers: { title: n => `${plural(n, 'leaver')} to process`, body: 'A manager has flagged someone as having left.', href: '/admin/requests' },
  kpi_rejected: { title: () => 'Your manager sent your KPI back', body: 'Make the changes they asked for, then submit it again.', href: '/my-kpi' },
  month_returned: { title: n => `${plural(n, 'month')} sent back to you`, body: 'Your manager has asked for a correction before scoring it.', href: '/history' },
  kpi_approved: { title: () => 'Your KPI has been approved', body: 'Monthly assessments are open — start with the months already gone.', href: '/history' },
  month_scored: { title: n => `${plural(n, 'month')} scored`, body: 'Your manager has finished. The result is on your record.', href: '/history' },
  score_query_answered: { title: n => `${plural(n, 'query', 'queries')} answered`, body: 'Your manager has replied to what you asked about.', href: '/history' },
  support_answered: { title: n => `${plural(n, 'request')} answered`, body: 'HR or Software has replied to what you asked.', href: '/support' },
  template_pushed: { title: n => `${plural(n, 'KPI template')} changed below you`, body: 'A manager in your line changed a template and applied it to the people on it.', href: '/team/templates' },
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let input: Record<string, unknown>
  try { input = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
  const db = admin()

  // SW Admin sends what a desk asked for (0299; the user, 19 Nov: "notification also need approval"): the request's
  // own words, as that desk, from whoever asked. Taken first, so a second press sends nothing.
  let approved: { asked_by: string | null; sent_as: string } | null = null
  if (input.action === 'approve_request') {
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: sw } = await user.rpc('is_sw_admin')
    if (!sw) return json({ error: 'Only SW Admin approves' }, 403)
    const { data: me } = await user.rpc('current_employee_id')
    const { data: r } = await db.from('push_requests').update({ status: 'sent', decided_by: me ?? null, decided_at: new Date().toISOString() })
      .eq('id', String(input.request_id ?? '')).eq('status', 'pending').select('*').maybeSingle()
    if (!r) return json({ error: 'It is not waiting for approval' }, 404)
    approved = { asked_by: r.asked_by, sent_as: r.sent_as }
    input = { ...(r.payload as Record<string, unknown>), action: r.kind }
  }

  // Cyrix Meet relay (the user, 15 Dec: calls on 4G cancelled while connecting): the ExpressTURN login, from the
  // secrets, only to a signed-in test login. Comes before the devices-off check: it sends nothing to a phone.
  if (input.action === 'meet_ice') {
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: u } = await user.auth.getUser()
    const who = String(u?.user?.email ?? '').split('@')[0].toUpperCase()
    if (!['E6666', 'E7777', 'E8888', 'E9999'].includes(who)) return json({ error: 'Not allowed' }, 403)
    const username = Deno.env.get('EXPRESSTURN_USER'), credential = Deno.env.get('EXPRESSTURN_PASS')
    const ice: unknown[] = [{ urls: ['stun:stun.l.google.com:19302'] }]
    if (username && credential) ice.push({ urls: ['turn:free.expressturn.com:3478?transport=udp', 'turn:free.expressturn.com:3478?transport=tcp'], username, credential })
    return json({ iceServers: ice })
  }

  // Switched off by SW Admin (0161): nothing reaches a phone or desktop.
  // The app itself carries on — a message still lands in the bell (the
  // user: "when disabled means only device notification, not in app").
  const { data: on } = await db.rpc('push_is_enabled')
  const devicesOn = on !== false
  // Reminders still reach the bell with devices off (0175), like a sent message.
  if (!devicesOn && input.action !== 'send' && input.action !== 'digest' && input.action !== 'reminders') return json({ off: true })

  // Cyrix Meet demo (the user, 15 Dec): a test login rings another test login whose phone is locked or elsewhere.
  if (input.action === 'meet_ring') {
    if (!devicesOn) return json({ off: true })
    const TEST = ['E6666', 'E7777', 'E8888', 'E9999']
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: u } = await user.auth.getUser()
    const from = String(u?.user?.email ?? '').split('@')[0].toUpperCase()
    const to = String(input.to ?? '').toUpperCase()
    if (!TEST.includes(from) || !TEST.includes(to)) return json({ error: 'Not allowed' }, 403)
    const { data: rows } = await db.from('employees').select('id, ecode, full_name').in('ecode', [from, to])
    const caller = rows?.find(r => r.ecode === from), callee = rows?.find(r => r.ecode === to)
    if (!callee) return json({ error: 'Not found' }, 404)
    const name = String(caller?.full_name ?? from).trim()
    return json(await deliver(db, [String(callee.id)], {
      title: `${name} is calling you`, body: 'Cyrix Meet · tap to answer',
      url: `/meet?answer=${encodeURIComponent(from)}&name=${encodeURIComponent(name)}`, tag: `meet-${from}`,
    }))
  }

  // ---- the timers ----
  if (input.action === 'bell' || input.action === 'reminders' || input.action === 'queued') {
    if (req.headers.get('x-push-key') !== Deno.env.get('PUSH_REMINDER_KEY')) return json({ error: 'Not allowed' }, 403)

    // A module or BEMMP project just given (0233), or a Quotation tracker step (BEMMP 0049): sent the moment it is, not on the next round.
    if (input.action === 'queued') return json(await sendQueued(db, ['travel', 'ops', 'module', 'bemmp']))

    if (input.action === 'bell') {
      const { data, error } = await db.rpc('push_bell_due')
      if (error) return json({ error: error.message }, 500)
      const total: Tally = { people: 0, devices: 0, delivered: 0, failed: 0 }
      for (const r of (data ?? []) as Array<{ employee_id: string; kind: string; n: number; detail: string | null }>) {
        // Revive Lab (0160): the tickets themselves, in the words of its Waiting on you.
        const p: Payload | null = r.kind === 'revive'
          ? { title: `${plural(r.n, 'Revive Lab ticket')} waiting for you`, body: r.detail ?? '', url: '/revive/', tag: 'bell-revive' }
          : r.kind === 'revive_team'
          ? { title: 'Revive Lab · your team', body: r.detail ?? `${plural(r.n, 'ticket')} raised in your team`, url: '/revive/', tag: 'bell-revive-team' }
          // My Task (0220): what the manager did on the person's tasks; to the manager, the progress on what they assigned.
          : r.kind === 'tasks'
          ? { title: r.n === 1 ? 'My Task · an update for you' : `My Task · ${r.n} tasks with updates`, body: r.detail ?? '', url: '/tasks/my-task', tag: 'bell-tasks' }
          : r.kind === 'tasks_team'
          ? { title: r.n === 1 ? 'My Team Task · an update' : `My Team Task · ${r.n} tasks with updates`, body: r.detail ?? '', url: '/tasks/team', tag: 'bell-tasks-team' }
          : BELL[r.kind] ? { title: BELL[r.kind].title(r.n), body: BELL[r.kind].body, url: '/kpi' + BELL[r.kind].href, tag: 'bell-' + r.kind } : null
        if (!p) continue
        const t = await deliver(db, [r.employee_id], p)
        total.people += t.people; total.devices += t.devices; total.delivered += t.delivered; total.failed += t.failed
      }
      // A Cyrix Digest meeting about to start (0163): everybody, 15 minutes before, once.
      const { data: soon } = await db.rpc('digest_meetings_due')
      for (const m of (soon ?? []) as Array<{ id: string; title: string; meet_at: string; meet_place: string | null }>) {
        const at = new Date(m.meet_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
        const words = joinWords(m)('')
        const { data: claim, error: dup } = await db.from('push_messages').insert({
          kind: 'reminder', title: words.title, body: `The meeting starts at ${at}. Join is open now.`,
          url: '/', target: { kind: 'reminder', side: 'meeting' }, dedupe_key: 'digest-reminder:' + m.id,
        }).select('id').single()
        if (dup || !claim) continue
        // With each person's name (the user, 15 Oct).
        const { data: a } = await db.from('digest_posts').select('audience_ids').eq('id', m.id).maybeSingle()
        const t = await deliverNamed(db, joinWords(m), a?.audience_ids ?? null)
        await db.from('push_messages').update(t).eq('id', claim.id)
      }
      const travel = await sendQueued(db, ['travel', 'ops', 'module', 'bemmp'])
      total.people += travel.people; total.devices += travel.devices; total.delivered += travel.delivered; total.failed += travel.failed
      return json(total)
    }

    // The meeting-day morning reminder (0201), with the 09:30 run: a meeting today that was posted
    // before today. One posted today gets only the Join reminder.
    const { data: today_meetings } = await db.rpc('digest_meetings_today')
    for (const m of (today_meetings ?? []) as Array<{ id: string; title: string; meet_at: string; meet_place: string | null }>) {
      const words = morningWords(m)('')
      const { data: claim, error: dup } = await db.from('push_messages').insert({
        kind: 'reminder', title: words.title, body: words.body,
        url: '/', target: { kind: 'reminder', side: 'meeting-day' }, dedupe_key: 'digest-morning:' + m.id,
      }).select('id').single()
      if (dup || !claim) continue
      const { data: a } = await db.from('digest_posts').select('audience_ids').eq('id', m.id).maybeSingle()
      const t = devicesOn ? await deliverNamed(db, morningWords(m), a?.audience_ids ?? null) : { people: 0, devices: 0, delivered: 0, failed: 0 }
      await db.from('push_messages').update(t).eq('id', claim.id)
    }

    const { data, error } = await db.rpc('push_reminders_due')
    if (error) return json({ error: error.message }, 500)
    const rows = (data ?? []) as Array<{ employee_id: string; side: string; title: string; body: string; url: string }>
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10)
    const out: Record<string, Tally | 'already sent'> = {}
    for (const side of ['open', 'tm', 'manager']) {
      const mine = rows.filter(r => r.side === side)
      if (!mine.length) continue
      // Once a day, whoever calls: the ledger row is the claim.
      const { data: claim, error: dup } = await db.from('push_messages').insert({
        kind: 'reminder', title: mine[0].title, body: mine[0].body, url: mine[0].url,
        target: { kind: 'reminder', side }, dedupe_key: `reminder:${side}:${today}`,
      }).select('id').single()
      if (dup) { out[side] = 'already sent'; continue }
      const people = [...new Set(mine.map(r => r.employee_id))]
      // Into everyone's in-app bell (0175; the user, 12 Oct: on the last day 62 of 64 heard nothing,
      // because only people with device notifications on were told).
      for (let i = 0; i < people.length; i += 500) {
        await db.from('push_inbox').insert(people.slice(i, i + 500).map(employee_id => ({ message_id: claim!.id, employee_id })))
      }
      // Same words for everyone on a side; the link is per month and the same too.
      const t = devicesOn
        ? await deliver(db, people, { title: mine[0].title, body: mine[0].body, url: mine[0].url, tag: 'reminder-' + side })
        : { people: people.length, devices: 0, delivered: 0, failed: 0 }
      await db.from('push_messages').update(t).eq('id', claim!.id)
      out[side] = t
    }
    return json(out)
  }

  // ---- Travel Expense (te_0027): the messages this person's step just made ----
  if (input.action === 'travel') {
    const auth = req.headers.get('Authorization') ?? ''
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    })
    const { data: me } = await user.rpc('current_employee_id')
    if (!me) return json({ error: 'Not allowed' }, 403)
    return json(await sendQueued(db, ['travel', 'ops'], me as string))
  }

  // ---- a Digest upload's Remind (0346): the bell line it just wrote, to phones too (16 Dec: it reached the bell only) ----
  if (input.action === 'digest_remind') {
    const auth = req.headers.get('Authorization') ?? ''
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    })
    const { data: me } = await user.rpc('current_employee_id')
    if (!me) return json({ error: 'Not allowed' }, 403)
    return json(await sendQueued(db, ['manual'], me as string))
  }

  // ---- a draft sent as a test (0187): only to the people it was sent to, on their devices ----
  if (input.action === 'digest_test') {
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: ok } = await user.rpc('digest_can_edit', { p_id: String(input.post_id ?? '') })
    if (!ok) return json({ error: 'Only a desk that can edit it' }, 403)
    const { data: post } = await db.from('digest_posts').select('id, title, testers').eq('id', String(input.post_id ?? '')).maybeSingle()
    if (!post) return json({ error: 'That post is not there' }, 404)
    const t = await deliver(db, (post.testers ?? []) as string[],
      { title: 'Test · ' + post.title, body: 'Only you can see this test in Cyrix Digest.', url: '/?post=' + post.id, tag: 'digest-test-' + post.id })
    return json(t)
  }

  // ---- the posting desk replied to a comment (0202): to whoever wrote the comment ----
  if (input.action === 'digest_reply') {
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: c } = await db.from('digest_comments').select('id, post_id, employee_id, reply, reply_desk').eq('id', String(input.comment_id ?? '')).maybeSingle()
    if (!c || !c.reply) return json({ skipped: true })
    const { data: ok } = await user.rpc('digest_can_edit', { p_id: c.post_id })
    if (!ok) return json({ error: 'Only a desk that can edit it' }, 403)
    const { data: post } = await db.from('digest_posts').select('id, title').eq('id', c.post_id).maybeSingle()
    const desk = ({ hr: 'HR', it: 'IT', mkt: 'Marketing', mgmt: 'Management' } as Record<string, string>)[c.reply_desk ?? ''] ?? 'Cyrix Digest'
    const t = await deliver(db, [c.employee_id], {
      title: `${desk} replied · ${post?.title ?? 'Cyrix Digest'}`,
      body: String(c.reply).slice(0, 180),
      url: '/?post=' + c.post_id, tag: 'digest-reply-' + c.id,
    })
    return json(t)
  }

  // ---- a Cyrix Digest post, from HR or IT (0163): into everybody's bell, and their devices ----
  if (input.action === 'digest') {
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    })
    const { data: desk } = await user.rpc('digest_can_post')
    if (!desk && !approved) return json({ error: 'Only HR Admin or IT Admin can post to Cyrix Digest' }, 403)
    const { data: post } = await db.from('digest_posts').select('*').eq('id', String(input.post_id ?? '')).is('deleted_at', null).maybeSingle()
    if (!post) return json({ error: 'That post is not there' }, 404)
    // Waiting for SW Admin (0299): nobody is told until it is out.
    if (!post.published_at) return json({ people: 0, devices: 0, delivered: 0, failed: 0, waiting: true })
    const when = post.kind === 'meeting'
      ? new Date(post.meet_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
      : ''
    const KIND: Record<string, string> = { meeting: 'Meeting', poll: 'Poll', announcement: 'Announcement', alert: 'Alert', notice: 'Notice', vacancy: 'Vacancy', form: 'Form', video: 'Video' }
    // The meeting link arriving after the meeting was announced (0180): a short second notice.
    const linkAdded = input.link_added === true && post.kind === 'meeting' && !!post.meet_link
    const title = linkAdded
      ? 'Meeting link added · ' + post.title
      : (KIND[post.kind] ?? 'Cyrix Digest') + ' · ' + post.title
    // Sent again from the desk's Send notification (the user, 17 Oct): its own second line, when typed.
    const subtitle = String(input.subtitle ?? '').trim().slice(0, 140)
    const resend = typeof input.subtitle === 'string'
    if (resend && !post.published_at) return json({ error: 'Publish it first' }, 400)
    if (resend && !approved) {
      const { data: sw } = await user.rpc('is_sw_admin')
      if (!sw) return json({ error: 'SW Admin approves this first' }, 403)
    }
    const body = subtitle ? subtitle
      : linkAdded
      ? `${when} · Join from Cyrix Digest.`
      : post.kind === 'meeting'
      ? `${when}${post.meet_place ? ' · ' + post.meet_place : ''}`
      : post.kind === 'poll' ? 'Have your say in Cyrix Digest.'
      : post.kind === 'form' ? 'Fill it in, in Cyrix Digest.'
      : post.kind === 'quiz' ? 'Take the quiz in Cyrix Digest.'
      : String(post.body ?? '').replace(/\s+/g, ' ').slice(0, 140)
    const { data: me } = await user.rpc('current_employee_id')
    // Sent to chosen people (0242): them alone.
    const people: string[] = post.audience_ids ?? await everyone(db)
    const { data: row } = await db.from('push_messages').insert({
      kind: 'manual', title, body, url: '/', target: { kind: 'digest', post: post.id }, sent_by: approved ? approved.asked_by : me ?? null, sent_as: approved?.sent_as ?? post.posted_as ?? desk,
    }).select('id').single()
    // Not into the in-app bell (0176; the user, 12 Oct: "keep digest out of kpi bell"):
    // the post is on the portal home, and goes to devices.
    // A resend gets its own tag, so it shows again rather than quietly replacing the first.
    const tag = 'digest-' + post.id + (resend ? '-' + Date.now() : '')
    const t = devicesOn ? await deliver(db, people, { title, body, url: '/?post=' + post.id, tag }) : { people: people.length, devices: 0, delivered: 0, failed: 0 }
    if (row) await db.from('push_messages').update(t).eq('id', row.id)
    return json(t)
  }

  // ---- a message from HR or SW Admin ----
  if (input.action === 'send') {
    const auth = req.headers.get('Authorization') ?? ''
    const user = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false }, global: { headers: { Authorization: auth } },
    })
    const title = String(input.title ?? '').trim().slice(0, 80) || 'Cyrix'
    const body = String(input.body ?? '').trim().slice(0, 400)
    if (!body) return json({ error: 'Type the message first' }, 400)
    // Sent as HR or as SW Admin (0159): only that desk sees it afterwards.
    const as = approved ? approved.sent_as : input.as === 'sw' ? 'sw' : 'hr'
    // HR's message waits for SW Admin (0299); SW Admin's own goes at once.
    if (!approved && as !== 'sw') return json({ error: 'SW Admin approves this first' }, 403)
    const { data: ok } = await user.rpc('push_desk_ok', { p_as: approved ? 'sw' : as })
    if (!ok) return json({ error: as === 'sw' ? 'Only SW Admin can send from here' : 'Only HR Admin can send from here' }, 403)
    // A thousand at a time, as `everyone` reads them: "Everyone" is more than 1,000 people.
    const people: string[] = []
    for (let from = 0; ; from += 1000) {
      const { data: ids, error } = await user.rpc('push_audience', { p_target: input.target }).order('employee_id').range(from, from + 999)
      if (error) return json({ error: error.message }, 403)
      people.push(...((ids ?? []) as Array<{ employee_id: string }>).map(r => r.employee_id))
      if (!ids || ids.length < 1000) break
    }
    const { data: me } = await user.rpc('current_employee_id')
    const { data: row } = await db.from('push_messages').insert({
      kind: 'manual', title, body, url: '/', target: input.target, sent_by: approved ? approved.asked_by : me ?? null, sent_as: as,
    }).select('id').single()
    // Into everybody's bell first (0158), devices or not.
    if (row) {
      for (let i = 0; i < people.length; i += 500) {
        await db.from('push_inbox').insert(people.slice(i, i + 500).map(employee_id => ({ message_id: row.id, employee_id })))
      }
    }
    const t = devicesOn
      // The portal, not KPI (the user, 12 Oct: a test message "was not kpi related" but opened KPI).
      ? await deliver(db, people, { title, body, url: '/', tag: 'msg-' + (row?.id ?? '') })
      : { people: people.length, devices: 0, delivered: 0, failed: 0 }
    if (row) await db.from('push_messages').update(t).eq('id', row.id)
    return json(t)
  }

  return json({ error: 'Unknown action' }, 400)
})
