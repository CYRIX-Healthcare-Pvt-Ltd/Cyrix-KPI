import { useEffect, useState } from 'react'
import { X, KeyRound, Trash2, Save, UserCheck, UserX } from 'lucide-react'
import { supabase, friendlyError } from '@/lib/supabase'
import { Alert, Spinner } from '@/components/ui'
import { emailFeedback, OFFICIAL_DOMAIN } from '@/lib/officialEmail'
import { useAuth } from '@/contexts/AuthContext'

/**
 * Correcting or removing one employee record.
 *
 * HR could add somebody and then never touch the row again — a typo in a
 * name, a wrong manager, or a test record like E9999 stayed exactly as
 * typed. The row policy has always allowed HR to write; nothing on the
 * screen ever did.
 *
 * The login button is here rather than on the add form because it is the
 * thing most likely to be missing on a record that already exists: Add
 * employee never created one, so everybody added through the screen
 * before now has an employee record and no account.
 */
interface Row {
  ecode: string
  full_name: string
  designation: string | null
  department: string | null
  function_name: string | null
  /* Where the company writes to them: the password code on a forgotten
     password, and every notification the app sends. Somebody whose
     address is wrong on the record is somebody who cannot get back in,
     and until now the only person who could fix it was them. */
  work_email: string | null
  is_active: boolean
  auth_user_id: string | null
  reporting_manager_id: string | null
}

export default function EditEmployee({
  ecode, onClose, onSaved, emailOnly = false,
}: {
  ecode: string
  /** IT_ADMIN (0151): the official email alone, saved through it_set_work_email. */
  emailOnly?: boolean
  onClose: () => void
  onSaved: () => void
}) {
  // Deleting a record is HR's alone — hr_delete_employee refuses anybody
  // else, and a button that always errors is worse than no button. SW
  // admin corrects records and issues logins; HR owns who exists.
  const { isHrAdmin } = useAuth()
  const [row, setRow] = useState<Row | null>(null)
  const [managerCode, setManagerCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [wasActive, setWasActive] = useState(true)

  // Escape closes, like every other dialog here.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // The functions already in use, for the dropdown (the user, 21 Nov), read in pages past the 1,000-row cap.
  const [functions, setFunctions] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    ;(async () => {
      const seen = new Set<string>()
      for (let from = 0; ; from += 1000) {
        const { data } = await supabase.from('employees').select('function_name').not('function_name', 'is', null).order('id').range(from, from + 999)
        for (const x of data ?? []) if (x.function_name?.trim()) seen.add(x.function_name.trim())
        if (!data || data.length < 1000) break
      }
      if (alive) setFunctions([...seen].sort((a, b) => a.localeCompare(b)))
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data, error: err } = await supabase
        .from('employees')
        .select('ecode, full_name, designation, department, function_name, work_email, is_active, auth_user_id, reporting_manager_id')
        .eq('ecode', ecode).maybeSingle()
      if (!alive) return
      if (err) { setError(friendlyError(err)); return }
      setRow(data as Row)
      setWasActive(!!data?.is_active)
      if (data?.reporting_manager_id) {
        const { data: mgr } = await supabase
          .from('employees').select('ecode')
          .eq('id', data.reporting_manager_id).maybeSingle()
        if (alive && mgr) setManagerCode(mgr.ecode)
      }
    })()
    return () => { alive = false }
  }, [ecode])

  const set = <K extends keyof Row>(k: K) => (v: Row[K]) =>
    setRow(r => (r ? { ...r, [k]: v } : r))

  const save = async () => {
    if (!row) return
    setBusy(true); setError(null); setNotice(null)
    try {
      /*
        The manager is typed as a code and stored as an id. Looked up
        rather than trusted: a code that matches nobody would otherwise
        be saved as "no manager", which reads on every screen as a person
        at the top of the company.
      */
      if (emailOnly) {
        const { error: err } = await supabase.rpc('it_set_work_email', { p_ecode: row.ecode, p_email: row.work_email ?? '' })
        if (err) throw new Error(friendlyError(err))
        if (!wasActive && row.is_active) {
          const { error: act } = await supabase.rpc('it_set_active', { p_ecode: row.ecode })
          if (act) throw new Error(friendlyError(act))
        }
        onSaved()
        onClose()
        return
      }
      let managerId: string | null = null
      const wanted = managerCode.trim().toUpperCase()
      if (wanted) {
        const { data: mgr } = await supabase
          .from('employees').select('id').eq('ecode', wanted).maybeSingle()
        if (!mgr) throw new Error(`No employee with code ${wanted}`)
        managerId = mgr.id
      }

      const { error: err } = await supabase.from('employees').update({
        full_name: row.full_name.trim(),
        designation: row.designation?.trim() || null,
        department: row.department?.trim() || null,
        function_name: row.function_name?.trim() || null,
        work_email: row.work_email?.trim().toLowerCase() || null,
        is_active: row.is_active,
        reporting_manager_id: managerId,
      }).eq('ecode', row.ecode)
      if (err) throw new Error(friendlyError(err))

      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.')
    } finally {
      setBusy(false)
    }
  }

  const createLogin = async () => {
    setBusy(true); setError(null); setNotice(null)
    try {
      const { data, error: err } = await supabase.rpc('hr_create_login', { p_ecode: ecode })
      if (err) throw new Error(friendlyError(err))
      const said = data as { ok: boolean; detail?: string; email?: string }
      if (!said.ok) throw new Error(said.detail ?? 'Could not create a login.')
      setNotice(
        `Login created. They sign in as ${ecode} with ${ecode} as the password, ` +
        'and should change it.',
      )
      setRow(r => (r ? { ...r, auth_user_id: 'made' } : r))
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create a login.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true); setError(null)
    try {
      const { data, error: err } = await supabase.rpc('hr_delete_employee', { p_ecode: ecode })
      if (err) throw new Error(friendlyError(err))
      const said = data as { ok: boolean; detail?: string }
      if (!said.ok) throw new Error(said.detail ?? 'Could not remove that record.')
      onSaved()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove that record.')
      setConfirmDelete(false)
    } finally {
      setBusy(false)
    }
  }

  // IT (0327): only to make an inactive person active again; making somebody inactive stays HR's and SW Admin's.
  // Active is a switch rather than a field, because it is the one thing here that changes what somebody can do rather
  // than what a screen says about them.
  const activeSwitch = row && (
    <button
      type="button"
      onClick={() => set('is_active')(!row.is_active)}
      className={`flex w-full items-center gap-2.5 rounded-xl border p-3 text-left ${
        row.is_active
          ? 'border-emerald-200 bg-emerald-50'
          : 'border-ink-200 bg-ink-50'
      }`}
    >
      {row.is_active
        ? <UserCheck className="h-4 w-4 shrink-0 text-emerald-700" />
        : <UserX className="h-4 w-4 shrink-0 text-ink-400" />}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink-900">
          {row.is_active ? 'Active' : 'Not active'}
        </span>
        <span className="block text-xs text-ink-500">
          {row.is_active
            ? 'They can sign in and appear on their manager\'s team.'
            : 'They cannot sign in and are off every list.'}
        </span>
      </span>
    </button>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-shade/50 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Edit ${ecode}`}
    >
      <div
        className="animate-pop-in max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-ink-900">Edit employee</h3>
            <p className="mt-0.5 text-sm text-ink-500">
              {ecode} — the code itself is changed from Change codes, so their
              history follows them.
            </p>
          </div>
          <button onClick={onClose} className="btn-icon shrink-0" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}
        {notice && <div className="mt-3"><Alert kind="success">{notice}</Alert></div>}

        {!row ? (
          <p className="py-8 text-center text-sm text-ink-500">Loading…</p>
        ) : (
          <>
            <div className="mt-4 space-y-3">
              {!emailOnly && (
              <>
              <Field label="Full name" value={row.full_name} onChange={set('full_name')} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Designation" value={row.designation ?? ''} onChange={set('designation')} />
                <Field label="Department" value={row.department ?? ''} onChange={set('department')} />
              </div>
              </>
              )}
              {/* Checked as it is typed, and never refused: the warning
                  is about whether mail will reach them, which is a thing
                  to know rather than a thing to be stopped by. */}
              <div>
                <Field
                  label="Work email"
                  value={row.work_email ?? ''}
                  onChange={v => set('work_email')(v)}
                  placeholder={`name@${OFFICIAL_DOMAIN}`}
                />
                {emailFeedback(row.work_email ?? '', false) && (
                  <p className="mt-1 text-xs text-amber-700">
                    {emailFeedback(row.work_email ?? '', false)}
                  </p>
                )}
              </div>

              {emailOnly && !wasActive && activeSwitch}

              {!emailOnly && (
              <>
              <div className="grid gap-3 sm:grid-cols-2">
                {/* The business unit — RJBEMP, Care 360, TCQAS. What the
                    KPI report groups by. */}
                <label className="block">
                  <span className="label">Function</span>
                  <select className="input mt-1" value={row.function_name ?? ''} onChange={e => set('function_name')(e.target.value)}>
                    <option value="">Choose…</option>
                    {[...new Set([...(row.function_name ? [row.function_name] : []), ...functions])].map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
                <Field
                  label="Manager's employee code"
                  value={managerCode}
                  onChange={v => setManagerCode(v.toUpperCase())}
                  placeholder="E551"
                />
              </div>

              {activeSwitch}
              </>
              )}
            </div>

            {/* The gap that made this dialog necessary. Add employee never
                created an account, so the person could not sign in and the
                sign-in screen could only say the password was wrong. */}
            {!row.auth_user_id && !emailOnly && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm font-medium text-amber-900">
                  This person has no login
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  They cannot sign in at all, and the sign-in screen can only tell
                  them the password is wrong.
                </p>
                <button onClick={createLogin} disabled={busy} className="btn-secondary mt-2">
                  {busy ? <Spinner className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
                  Create their login
                </button>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <button onClick={save} disabled={busy || !row.full_name.trim()} className="btn-primary">
                {busy ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
                Save changes
              </button>
              <button onClick={onClose} className="btn-secondary">Cancel</button>

              {/* Deliberately last and apart. The function refuses anybody
                  with a KPI, a submission or reports, and says which —
                  those are deactivated, not deleted. */}
              {isHrAdmin && (
                <button
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy}
                  className="btn-secondary ml-auto !text-cyrixRed-700"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              )}
            </div>

            {confirmDelete && (
              <div className="mt-3 rounded-xl border border-cyrixRed-200 bg-cyrixRed-50 p-3">
                <p className="text-sm font-medium text-cyrixRed-900">
                  Delete {row.full_name} for good?
                </p>
                <p className="mt-0.5 text-xs text-cyrixRed-800">
                  Their login goes with them. This is refused if they have a KPI,
                  any assessment, or anybody reporting to them.
                </p>
                <div className="mt-2 flex gap-2">
                  <button onClick={remove} disabled={busy} className="btn-danger">
                    {busy && <Spinner className="h-4 w-4" />} Yes, delete
                  </button>
                  <button onClick={() => setConfirmDelete(false)} className="btn-secondary">
                    Keep
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function Field({
  label, value, onChange, placeholder,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="input mt-1"
        value={value}
        placeholder={placeholder}
        onChange={e => onChange(e.target.value)}
      />
    </label>
  )
}
