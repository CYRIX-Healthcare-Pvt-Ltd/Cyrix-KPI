import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BellRing, Download, Loader2, Mail } from 'lucide-react'
import { supabase, friendlyError } from '@/lib/supabase'

/**
 * A Digest Upload's files (0345; the user, 14 Dec: "hr can download it zip file inside it should have all uploaded
 * files, ie ecode - name"): how many have sent theirs, a bell to the rest, and one ZIP of "E1234 - Name.pdf".
 */
export type UploadItem = { ecode: string; full_name: string; department: string | null; path: string | null; file_name: string | null; size_bytes: number | null; uploaded_at: string | null }

const safe = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
const extOf = (n: string | null) => (/\.([A-Za-z0-9]{1,5})$/.exec(n ?? '')?.[1] ?? 'pdf').toLowerCase()

type Item = UploadItem
/** Everybody the post went to, with their file if they sent one: shared by the card and the Uploaded / Not uploaded lens. */
export function useUploadList(postId: string, enabled = true) {
  return useQuery({
    queryKey: ['digest_upload_list', postId],
    enabled,
    staleTime: 0, refetchInterval: 60_000,
    queryFn: async () => {
      const out: Item[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.rpc('digest_upload_list', { p_id: postId }).range(from, from + 999)
        if (error) throw new Error(friendlyError(error))
        out.push(...((data ?? []) as Item[]))
        if (!data || data.length < 1000) return out
      }
    },
  })
}
type MailStatus = { count: number; last_seq: number | null; last_at: string | null; sent: number; waiting: number; failed: number; today: boolean } | null
const fmtAt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\b(am|pm)\b/i, m => m.toLowerCase())

export default function UploadFiles({ postId, title, published }: { postId: string; title: string; published: boolean }) {
  const { data: items = [], refetch } = useUploadList(postId)
  // Mail the missing (0346): every desk since the user's "make it live for all desks" (14 Dec).
  const canMail = true
  const { data: mail, refetch: refetchMail } = useQuery({
    queryKey: ['digest_upload_mail_status', postId],
    enabled: canMail && published,
    staleTime: 0,
    refetchInterval: q => ((q.state.data as MailStatus)?.waiting ? 15_000 : 60_000),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('digest_upload_mail_status', { p_id: postId })
      if (error) throw new Error(friendlyError(error))
      return data as MailStatus
    },
  })
  const [busy, setBusy] = useState<'zip' | 'bell' | 'mail' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [got, setGot] = useState(0)
  const sent = items.filter(x => x.path)
  const total = items.length
  const pct = total ? Math.round((sent.length / total) * 100) : 0

  const remind = async () => {
    if (!window.confirm(`Send a bell to the ${total - sent.length} people who have not uploaded?`)) return
    setBusy('bell'); setMsg(null)
    try {
      const { data, error } = await supabase.rpc('digest_upload_remind', { p_id: postId })
      if (error) throw new Error(friendlyError(error))
      // The bell line, to their phones as well.
      const { data: sent } = await supabase.functions.invoke('push', { body: { action: 'digest_remind' } })
      const phones = (sent as { delivered?: number } | null)?.delivered ?? 0
      setMsg({ ok: true, text: `Reminded ${data as number} people${phones ? `, on ${phones} phones` : ''}.` })
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }) } finally { setBusy(null) }
  }

  const nextSeq = mail?.count ?? 0
  const mailWord = nextSeq === 0 ? 'Mail' : `Mail reminder ${nextSeq}`
  const sendMail = async () => {
    const missing = total - sent.length
    if (!window.confirm(`${nextSeq === 0 ? 'Mail' : `Mail Reminder ${nextSeq} to`} the ${missing} people who have not uploaded?\n\n${title}`)) return
    setBusy('mail'); setMsg(null)
    try {
      const { data, error } = await supabase.rpc('digest_upload_mail', { p_id: postId })
      if (error) throw new Error(friendlyError(error))
      const r = data as { seq: number; n: number }
      setMsg({ ok: true, text: `${r.seq === 0 ? 'Mail' : `Reminder ${r.seq}`} going to ${r.n} people. About 20 a minute.` })
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }) } finally { setBusy(null); void refetchMail() }
  }

  const zip = async () => {
    setBusy('zip'); setMsg(null); setGot(0)
    try {
      const { zipSync } = await import('fflate')
      const files: Record<string, Uint8Array> = {}
      const used = new Set<string>()
      for (let i = 0; i < sent.length; i += 100) {
        const part = sent.slice(i, i + 100)
        const { data: urls, error } = await supabase.storage.from('digest-files').createSignedUrls(part.map(x => x.path!), 600)
        if (error) throw new Error(friendlyError(error))
        await Promise.all(part.map(async (x, k) => {
          const u = urls?.[k]?.signedUrl
          if (!u) return
          const r = await fetch(u)
          if (!r.ok) return
          let name = safe(`${x.ecode} - ${x.full_name}`) + '.' + extOf(x.file_name)
          for (let n = 2; used.has(name); n++) name = safe(`${x.ecode} - ${x.full_name} (${n})`) + '.' + extOf(x.file_name)
          used.add(name)
          files[name] = new Uint8Array(await r.arrayBuffer())
          setGot(g => g + 1)
        }))
      }
      const out = zipSync(files, { level: 0 })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([out], { type: 'application/zip' }))
      a.download = `${safe(title).slice(0, 60) || 'Uploads'}.zip`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
      const short = sent.length - Object.keys(files).length
      if (short) setMsg({ ok: false, text: `${short} files could not be fetched. Try again.` })
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }) } finally { setBusy(null); void refetch() }
  }

  return (
    <div className="rounded-xl border border-ink-200 bg-surface p-4">
      <p className="text-2xl font-semibold tabular-nums text-ink-900">{sent.length} <span className="text-sm font-normal text-ink-500">of {total.toLocaleString('en-IN')} uploaded</span></p>
      <div className="mt-2 h-1.5 rounded-full bg-ink-200"><div className="h-1.5 rounded-full bg-emerald-600" style={{ width: `${pct}%` }} /></div>
      <div className={canMail ? 'mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3' : 'mt-3 grid grid-cols-2 gap-2'}>
        <button type="button" className="btn-secondary justify-center" disabled={busy !== null || !published || sent.length === total} onClick={() => void remind()}>
          {busy === 'bell' ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Remind {total - sent.length} missing
        </button>
        {canMail && (
          <button type="button" className="btn-secondary justify-center" disabled={busy !== null || !published || sent.length === total || !!mail?.today}
            title={mail?.today ? 'Mailed today. Mail again tomorrow.' : undefined} onClick={() => void sendMail()}>
            {busy === 'mail' || mail?.waiting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}{' '}
            {/* While it goes out, and once it is done today: x / y on the button (the user, 14 Dec: "mail send status ie 20/1212"). */}
            {mail?.today
              ? `${mail.waiting ? 'Mailing' : mail.last_seq ? `Reminder ${mail.last_seq} mailed` : 'Mailed'} ${mail.sent.toLocaleString('en-IN')} / ${(mail.sent + mail.waiting + mail.failed).toLocaleString('en-IN')}`
              : `${mailWord} · ${total - sent.length}`}
          </button>
        )}
        <button type="button" className="btn-primary justify-center" disabled={busy !== null || !sent.length} onClick={() => void zip()}>
          {busy === 'zip' ? <><Loader2 className="h-4 w-4 animate-spin" /> {got} of {sent.length}</> : <><Download className="h-4 w-4" /> Download ZIP</>}
        </button>
      </div>
      {canMail && mail?.last_at && (
        <p className="mt-2 text-xs text-ink-500">
          Last mailed {fmtAt(mail.last_at)}{mail.last_seq ? ` · Reminder ${mail.last_seq}` : ''} · {mail.sent} sent
          {mail.waiting > 0 && ` · ${mail.waiting} sending`}{mail.failed > 0 && ` · ${mail.failed} not sent`}
        </p>
      )}
      {msg && <p className={msg.ok ? 'mt-2 text-xs text-emerald-700' : 'mt-2 text-xs text-cyrixRed-600'}>{msg.text}</p>}
    </div>
  )
}
