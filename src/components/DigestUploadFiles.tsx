import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BellRing, Download, Loader2 } from 'lucide-react'
import { supabase, friendlyError } from '@/lib/supabase'

/**
 * A Digest Upload's files (0345; the user, 14 Dec: "hr can download it zip file inside it should have all uploaded
 * files, ie ecode - name"): how many have sent theirs, a bell to the rest, and one ZIP of "E1234 - Name.pdf".
 */
type Item = { ecode: string; full_name: string; department: string | null; path: string | null; file_name: string | null; size_bytes: number | null; uploaded_at: string | null }

const safe = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
const extOf = (n: string | null) => (/\.([A-Za-z0-9]{1,5})$/.exec(n ?? '')?.[1] ?? 'pdf').toLowerCase()

export default function UploadFiles({ postId, title, published }: { postId: string; title: string; published: boolean }) {
  const { data: items = [], refetch } = useQuery({
    queryKey: ['digest_upload_list', postId],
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
  const [busy, setBusy] = useState<'zip' | 'bell' | null>(null)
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
      setMsg({ ok: true, text: `Reminded ${data as number} people.` })
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }) } finally { setBusy(null) }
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
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className="btn-secondary justify-center" disabled={busy !== null || !published || sent.length === total} onClick={() => void remind()}>
          {busy === 'bell' ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />} Remind {total - sent.length} missing
        </button>
        <button type="button" className="btn-primary justify-center" disabled={busy !== null || !sent.length} onClick={() => void zip()}>
          {busy === 'zip' ? <><Loader2 className="h-4 w-4 animate-spin" /> {got} of {sent.length}</> : <><Download className="h-4 w-4" /> Download ZIP</>}
        </button>
      </div>
      {msg && <p className={msg.ok ? 'mt-2 text-xs text-emerald-700' : 'mt-2 text-xs text-cyrixRed-600'}>{msg.text}</p>}
    </div>
  )
}
