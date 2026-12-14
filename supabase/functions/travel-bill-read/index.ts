import { createClient } from 'npm:@supabase/supabase-js@2'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'

/**
 * Travel bills read again by AI (Travel te_0212; the user, 14 Dec: "do both"). The phone's free reader read a
 * handwritten DTDC "Amount collected 320" as ₹91 (the +91 of its phone number), a ₹110 Tamil bus ticket as ₹5, a ₹398
 * tax invoice as its ₹60.71 of tax. A ride, room stay or expense whose bills read under half its amount (Watch's
 * "Bill under amount") has its bills read here: Gemini (the newest Flash this key may use), GPT-4.1 on GitHub Models
 * when Gemini does not answer. The amount read takes the reading's place; the phone's is kept in phone_amount.
 * The AI is not told the amount claimed, so it cannot lean towards it.
 *
 * Called by pg_cron every 10 minutes with the push key: eight bills, newest first.
 * { "ids": [...], "dry": true } reads the bills named and saves nothing (to try it on bills).
 *
 * Deploy:  supabase functions deploy travel-bill-read --no-verify-jwt
 * Secrets: PUSH_REMINDER_KEY (as push), GEMINI_API_KEY and/or GITHUB_MODELS_TOKEN (as BEMMP's quotation reader).
 */

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const PROMPT = `You read a photo, screenshot or PDF of a bill, receipt, bus or train ticket, courier slip or payment screen that a field engineer in India attached to a travel expense claim.
Give the total amount that was paid, in rupees, as written on it, printed or handwritten. Use the final amount: Net total, Grand total, Total, Amount collected, Amount paid, "Rs :", "₹", "ரூ", "रु". Never a rate, a tax or GST line, a weight, a quantity, a distance, a phone number, a PIN code, a date or a bill number.
Several separate bills or tickets in one picture: add them up and say so. No amount paid on it at all: null.
Answer JSON only: {"amount": number or null, "where": "a few words: which line or box the amount is on"}`

const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf' }

type Read = { amount: number | null; where: string }
const clean = (o: { amount?: unknown; where?: unknown } | null): Read => {
  const n = typeof o?.amount === 'number' ? o.amount : typeof o?.amount === 'string' ? Number(String(o.amount).replace(/[^\d.]/g, '')) : NaN
  return { amount: Number.isFinite(n) && n > 0 && n < 200000 ? Math.round(n * 100) / 100 : null, where: String(o?.where ?? '').slice(0, 160) }
}
const parse = (s: string) => JSON.parse(s.replace(/^```(?:json)?\s*|\s*```$/g, ''))

// Google retires model names for new keys, so the newest Flash this key may use is looked up (as BEMMP's quote-boxes).
const ver = (n: string) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) ?? [0, '0'])[1])
async function flashModels(key: string): Promise<string[]> {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(5000) })
    const names = (((await r.json())?.models ?? []) as Array<{ name: string; supportedGenerationMethods?: string[] }>)
      .filter(m => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map(m => String(m.name).replace(/^models\//, ''))
      .filter(n => /^gemini-\d/.test(n) && ver(n) >= 3 && n.includes('-flash') && !/lite|exp|image|tts|audio|live|embed|thinking|-\d{3,}$/.test(n))
      .sort((a, b) => ver(b) - ver(a) || Number(/preview/.test(a)) - Number(/preview/.test(b)) || a.length - b.length)
    return names.length ? names.slice(0, 2) : ['gemini-3.8-flash']
  } catch { return ['gemini-3.8-flash'] }
}

async function gemini(key: string, model: string, mime: string, data: string): Promise<Read> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: PROMPT }] },
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data } }, { text: 'Read this bill.' }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    }),
    signal: AbortSignal.timeout(45000),
  })
  const body = await r.json().catch(() => null)
  if (!r.ok) throw new Error(body?.error?.message ?? `${r.status}`)
  return clean(parse(body?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''))
}

// GitHub Models takes pictures, not PDFs; its newer address first, the older one with the same token next.
async function github(token: string, model: string, mime: string, data: string): Promise<Read> {
  const ask = async (url: string, m: string) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model: m, temperature: 0, max_tokens: 300, response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: [{ type: 'text', text: 'Read this bill.' }, { type: 'image_url', image_url: { url: `data:${mime};base64,${data}` } }] }],
      }),
      signal: AbortSignal.timeout(45000),
    })
    const raw = await r.text()
    let body: { error?: { message?: string }; choices?: Array<{ message?: { content?: string } }> } | null = null
    try { body = JSON.parse(raw) } catch { /* not JSON */ }
    if (!r.ok) throw new Error(body?.error?.message ?? `${r.status} ${raw.slice(0, 60)}`)
    const out = String(body?.choices?.[0]?.message?.content ?? '')
    if (!out) throw new Error('empty answer')
    return clean(parse(out))
  }
  return ask('https://models.github.ai/inference/chat/completions', model)
    .catch(e => (/empty answer|200 OK|not json|Unexpected token/i.test(String(e?.message)) ? ask('https://models.inference.ai.azure.com/chat/completions', model.replace(/^openai\//, '')) : Promise.reject(e)))
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (req.headers.get('x-push-key') !== Deno.env.get('PUSH_REMINDER_KEY')) return json({ error: 'Not allowed' }, 403)
  const key = Deno.env.get('GEMINI_API_KEY'), gh = Deno.env.get('GITHUB_MODELS_TOKEN')
  if (!key && !gh) return json({ error: 'No AI key: set GEMINI_API_KEY or GITHUB_MODELS_TOKEN' }, 503)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const ask = await req.json().catch(() => ({})) as { ids?: string[]; dry?: boolean }
  const dry = ask.dry === true

  const { data: rows, error } = ask.ids?.length
    ? await db.from('te_bills').select('id, path').in('id', ask.ids.slice(0, 20))
    : await db.rpc('te_bill_ai_queue', { p_limit: 8 })
  if (error) return json({ error: error.message }, 500)

  const plan: Array<[string, (mime: string, data: string) => Promise<Read>]> = [
    ...(key ? (await flashModels(key)).map(m => [m, (mime: string, d: string) => gemini(key, m, mime, d)] as [string, (mime: string, data: string) => Promise<Read>]) : []),
    ...(gh ? (['openai/gpt-4.1', 'openai/gpt-4.1-mini'] as const).map(m => [m, (mime: string, d: string) => (mime === 'application/pdf' ? Promise.reject(new Error('no PDFs')) : github(gh, m, mime, d))] as [string, (mime: string, data: string) => Promise<Read>]) : []),
  ]
  const end = Date.now() + 120000
  const out: Array<Record<string, unknown>> = []
  for (const row of (rows ?? []) as Array<{ id: string; path: string }>) {
    if (Date.now() > end - 15000) break
    const mime = MIME[(row.path.split('.').pop() ?? '').toLowerCase()]
    const file = mime ? await db.storage.from('te-bills').download(row.path) : null
    if (!mime || !file?.data) {
      // Nothing to read: marked tried, its reading left as it was.
      const note = !mime ? 'not a picture or PDF' : `file not found: ${file?.error?.message ?? ''}`.slice(0, 120)
      if (!dry) await db.rpc('te_bill_ai_set', { p_id: row.id, p_amount: null, p_model: null, p_note: note })
      out.push({ id: row.id, skipped: note })
      continue
    }
    const data = encodeBase64(new Uint8Array(await file.data.arrayBuffer()))
    const why: string[] = []
    let got: { read: Read; model: string } | null = null
    for (const [model, call] of plan) {
      try { got = { read: await call(mime, data), model }; break } catch (e) { why.push(`${model}: ${String((e as Error).message).slice(0, 80)}`) }
    }
    if (!got) {
      // No AI answered (busy, out of the day's free requests): left for the next round.
      out.push({ id: row.id, error: why.join(' · ') })
      if (why.some(w => /quota|exhaust|rate|429/i.test(w))) break
      continue
    }
    if (!dry) {
      const { error: saved } = await db.rpc('te_bill_ai_set', { p_id: row.id, p_amount: got.read.amount, p_model: got.model, p_note: got.read.where })
      if (saved) { out.push({ id: row.id, error: saved.message }); continue }
    }
    out.push({ id: row.id, amount: got.read.amount, where: got.read.where, model: got.model })
  }
  return json({ dry, read: out.length, out })
})
