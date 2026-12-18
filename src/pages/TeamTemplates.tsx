import { useState, useMemo, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import clsx from 'clsx'
import {
  ArrowLeft, Plus, Upload, Trash2, Pencil, Save, X, FileSpreadsheet,
  Users, Building2, Info, UserPlus, Check, AlertTriangle, Search, Download, Loader2,
} from 'lucide-react'
import {
  useVisibleTemplates, useTemplateItems, useSaveTemplate,
  useScoringRules, useApplyTemplate, usePushTemplate, useArchiveTemplate,
  useTeamMemberTemplates, useTeamSubtree, currentFy, usePeopleKpis, useTemplateFromAssignment,
  type AssignOutcome, type TemplateReach,
} from '@/lib/queries'
import { parseEcodes } from '@/lib/ecodes'
import { useAuth } from '@/contexts/AuthContext'
import { currentReportingMonth } from '@/lib/fy'
import {
  findDuplicate, displayTemplateName, templateLabels, freeName, type ComparableRow,
} from '@/lib/templates'
import { JOB_ROLE_TOTAL } from '@/lib/sections'
import RowEditor, { blankRow, type Draft } from '@/components/KpiRowEditor'
import ReachChoice, { ReachConfirm } from '@/components/ReachChoice'
import { Alert, PageLoader, Spinner, EmptyState } from '@/components/ui'
import Dialog from '@/components/Dialog'
import type { KpiTemplateItem, VisibleTemplate } from '@/types/db'

/**
 * The KPI templates a manager keeps for their line.
 *
 * The problem this solves is eight engineers typing eight versions of one
 * KPI. A manager writes the rows once, names them, and everybody below
 * them starts from that instead of from an empty grid — which is also the
 * first time "Use my role's template" on the setup screen has had
 * anything to offer.
 *
 * Reached from My Team rather than from a tab of its own. A manager
 * already carries six, and this is not somewhere anybody goes daily: it
 * is set up in September and used every time somebody joins.
 */

/**
 * A template row is an assignment row, so it is edited by the same
 * editor — alternatives, the "try it" calculator and all. Anything less
 * would be a template that cannot say what the KPI it produces can.
 */
const fromItem = (i: KpiTemplateItem, idx: number): Draft => ({
  _key: crypto.randomUUID(),
  section: 'job_role',
  kra: i.kra,
  kpi_description: i.kpi_description,
  weightage: Number(i.weightage) || 0,
  target_value: i.target_value === null ? null : Number(i.target_value),
  target_unit: i.target_unit,
  scoring_rule: i.scoring_rule,
  rule_params: i.rule_params ?? {},
  sort_order: idx + 1,
  alternates: i.alternates ?? [],
})

export default function TeamTemplates() {
  const fy = currentFy()
  const fileRef = useRef<HTMLInputElement>(null)

  const { data: templates, isLoading } = useVisibleTemplates(fy)
  const ids = useMemo(() => (templates ?? []).map(t => t.id), [templates])
  const { data: itemsByTemplate } = useTemplateItems(ids)
  /*
    Archived, not deleted.

    A hard delete took the template row with kpi_template_items on the
    cascade — and kpi_assignments.source_template_id is ON DELETE SET
    NULL, so removing a template quietly severed every KPI that came
    from it. That is the link "23 people on this" is counted from, and
    the one the audit trail needs to say where somebody's rows came
    from. Archiving takes it out of every list and leaves both standing.
  */
  const remove = useArchiveTemplate()

  /** null when nothing is being edited; a draft when something is. */
  const [editing, setEditing] = useState<
    {
      id: string | null
      name: string
      rows: Draft[]
      inUse?: number
      /**
       * Who keeps it, when it is not yours: saving then takes your own
       * version rather than changing theirs (0138). Null for your own.
       */
      keeper?: string | null
      /** How many of your people are on it, and would move with you. */
      onMyTeam?: number
    } | null
  >(null)
  const [confirmDelete, setConfirmDelete] = useState<VisibleTemplate | null>(null)
  const [assigning, setAssigning] = useState<VisibleTemplate | null>(null)
  const [hunt, setHunt] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const { data: people, isFetching: lookingUp } = useTeamMemberTemplates(hunt, fy)
  const { data: peopleKpis } = usePeopleKpis((people ?? []).filter(p => !p.template_name).map(p => p.employee_id), fy)

  /*
    Name or keeper, one box for both.

    The list is everything under this person's own manager, which for a
    division head is dozens: "Engineer" kept by four different managers,
    and the one you want is the one whose name you already know.
  */
  const shown = useMemo(() => {
    const q = hunt.trim().toLowerCase()
    const all = templates ?? []
    if (!q) return all
    // The template's name only. An employee code in this box means a
    // person — that is answered by the lookup below the box — and
    // matching owners here showed templates for no visible reason.
    return all.filter(t => t.name.toLowerCase().includes(q))
  }, [templates, hunt])

  /*
    Two templates can now carry one name: a manager below you takes their
    own version of the one your people are on, and it keeps the name
    because it is the same role. The tag says whose. Computed over
    everything visible rather than per group, so the answer does not
    change depending on which heading you are reading under.
  */
  const labels = useMemo(() => templateLabels(templates ?? []), [templates])

  const mine = shown.filter(t => t.is_mine)

  // Download all (18 Dec): the whole KPI of everybody below this person, a sheet per function.
  const { employee: me } = useAuth()
  const [downloading, setDownloading] = useState(false)
  const [askWhich, setAskWhich] = useState(false)
  const downloadAll = async (direct: boolean) => {
    setAskWhich(false); setDownloading(true); setError(null)
    try {
      const { exportTeamKpis } = await import('@/lib/exportTemplates')
      await exportTeamKpis(fy, direct)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not download the templates.')
    } finally { setDownloading(false) }
  }
  const company = shown.filter(t => t.is_company)

  /** Everything that is not mine and not HR's: one group, one format. */
  const team = shown.filter(t => !t.is_mine && !t.is_company)

  /** Every template's rows, in the shape the duplicate check compares. */
  const existing = useMemo(
    () => (templates ?? []).map(t => ({
      id: t.id,
      name: t.name,
      rows: (itemsByTemplate?.get(t.id) ?? []) as ComparableRow[],
    })),
    [templates, itemsByTemplate],
  )

  const startBlank = () => {
    setError(null); setNotice(null)
    setEditing({ id: null, name: '', rows: [blankRow(1)] })
  }

  /**
   * Editing anything you can see.
   *
   * Your own changes in place. Somebody else's gives you your own version
   * of it when you save — theirs is not touched, and your own people move
   * onto yours (0138).
   */
  const startFrom = (t: VisibleTemplate) => {
    setError(null); setNotice(null)
    setEditing({
      id: t.id,
      name: t.name,
      rows: (itemsByTemplate?.get(t.id) ?? []).map(fromItem),
      inUse: Number(t.in_use ?? 0),
      keeper: t.is_mine ? null : t.is_company ? 'HR' : (t.owner_name ?? 'another manager'),
      onMyTeam: Number(t.on_my_team ?? 0),
    })
  }

  /** What New template can start from: everything this person can see. */
  const sources = useMemo(
    () => (templates ?? []).map(t => ({
      id: t.id,
      name: t.name,
      keeper: t.is_company ? 'HR' : t.is_mine ? 'yours' : (t.owner_name ?? null),
      items: itemsByTemplate?.get(t.id) ?? [],
    })),
    [templates, itemsByTemplate],
  )

  const onFile = async (file: File) => {
    setError(null); setNotice(null)
    try {
      const { parseKpiWorkbook } = await import('@/lib/excel')
      const parsed = parseKpiWorkbook(await file.arrayBuffer())
      const jobRows = parsed.rows.filter(r => r.section === 'job_role')
      if (jobRows.length === 0) {
        setError(parsed.errors[0] ?? 'No Job Role rows were found in that file.')
        return
      }
      setEditing({
        id: null,
        // The sheet name is nearly always the role, which is nearly
        // always the name the manager was about to type.
        name: parsed.sheetName?.trim().slice(0, 60) ?? '',
        rows: jobRows.map((r, idx) => ({
          _key: crypto.randomUUID(),
          section: 'job_role' as const,
          kra: r.kra,
          kpi_description: r.kpi_description,
          weightage: r.weightage,
          target_value: r.target_value,
          target_unit: r.target_unit,
          scoring_rule: r.scoring_rule,
          rule_params: r.rule_params,
          sort_order: idx + 1,
          alternates: [],
          // The importer guesses a scoring rule when the sheet does not
          // say. Carried through so the row is flagged here exactly as it
          // would be on the setup form — a guessed rule in a template is
          // a guess repeated onto everybody who uses it.
          _inferred: r.rule_inferred,
        })),
      })
      setNotice(
        `Read ${jobRows.length} Job Role row(s) from “${parsed.sheetName}”. ` +
        'Core values and ESMS are not imported — they are the same for ' +
        'everyone and are added to each KPI automatically.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file.')
    }
  }

  const onDelete = async () => {
    if (!confirmDelete) return
    setError(null)
    try {
      const out = await remove.mutateAsync(confirmDelete.id)
      setNotice(
        `Removed “${out.template}”. `
        + (out.people_keeping_it > 0
          ? `${out.people_keeping_it} ${out.people_keeping_it === 1 ? 'person keeps' : 'people keep'} `
            + 'the KPI it gave them, exactly as it is.'
          : 'Nobody was on it.'),
      )
      setConfirmDelete(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove that template.')
    }
  }

  if (isLoading) return <PageLoader />

  return (
    <div className="space-y-5">
      <Link to="/team" className="inline-flex items-center gap-1.5 text-sm text-ink-600 hover:text-ink-900">
        <ArrowLeft className="h-4 w-4" /> Back to my team
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink-900">Team KPI templates</h1>
          <p className="mt-0.5 hidden text-sm text-ink-500 sm:block">
            FY {fy} · the rows your people start from
          </p>
        </div>
        {!editing && (
          <div className="flex shrink-0 flex-wrap gap-2">
            {me && (
              <div className="relative">
                <button onClick={() => setAskWhich(o => !o)} disabled={downloading} className="btn-secondary" aria-expanded={askWhich}>
                  {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download all
                </button>
                {askWhich && (
                  <div className="absolute right-0 top-full z-20 mt-1 w-52 overflow-hidden rounded-lg border border-ink-200 bg-surface shadow-lg">
                    <button onClick={() => void downloadAll(true)} className="block w-full px-3 py-2.5 text-left text-sm text-ink-800 hover:bg-ink-50">My direct reportees</button>
                    <button onClick={() => void downloadAll(false)} className="block w-full border-t border-ink-100 px-3 py-2.5 text-left text-sm text-ink-800 hover:bg-ink-50">Full team</button>
                  </div>
                )}
              </div>
            )}
            <button onClick={() => fileRef.current?.click()} className="btn-secondary">
              <Upload className="h-4 w-4" /> New from Excel
            </button>
            <button onClick={startBlank} className="btn-primary">
              <Plus className="h-4 w-4" /> New template
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls,.xlsm"
        className="hidden"
        onChange={e => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      {editing ? (
        <TemplateEditor
          key={editing.id ?? 'new'}
          fy={fy}
          initial={editing}
          existing={existing}
          sources={sources}
          onCancel={() => setEditing(null)}
          /*
            The whole sentence, not the name: saving your own template,
            pushing one people carry, taking your own version of somebody
            else's and having it merge back into theirs are four different
            outcomes, and each says its own.
          */
          onSaved={message => { setEditing(null); setNotice(message) }}
        />
      ) : (
        <>
          {/* Desktop only; on a phone the groups below say it (the user, 12 Nov). */}
          <div className="hidden gap-3 rounded-xl border border-ink-200/70 bg-ink-50 p-4 text-sm sm:flex">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
            <div className="text-ink-600">
              <p className="font-medium text-ink-900">Who sees these</p>
              <p className="mt-1">
                Your own templates, the ones written by the people below you,
                and any your people are already on. Nothing from beside you or
                above you.
              </p>
              <p className="mt-1.5">
                Yours are yours to change. All of them can be handed to people
                with <span className="font-medium text-ink-800">Assign to</span>,
                and a new template can start from any of them.
              </p>
              <p className="mt-1.5">
                Targets come along as a starting point. Everything else — the
                KRAs, the weightages, how each row is scored — is what the
                template is actually for.
              </p>
            </div>
          </div>

          {(templates ?? []).length === 0 ? (
            <EmptyState icon={FileSpreadsheet} title="No templates yet">
              Write the KPI you agree with most of your team once, then hand it
              to them with Assign to instead of everybody typing it out.
            </EmptyState>
          ) : (
            <div className="space-y-5">
              {/*
                Always there, however short the list — because it is not
                only a filter on the list. Type an employee code and it
                answers the other question this screen gets asked: which
                template is that person on? Only for people below you;
                somebody in a colleague's team simply does not come back.
              */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
                <input
                  className="input pl-9"
                  value={hunt}
                  onChange={e => setHunt(e.target.value)}
                  placeholder="Search a template, or an employee code"
                  aria-label="Search templates or people"
                />
                {hunt && (
                  <button
                    onClick={() => setHunt('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-400 hover:text-ink-700"
                    aria-label="Clear search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {(people ?? []).length > 0 && (
                <section className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">
                    People
                  </p>
                  <ul className="divide-y divide-ink-100 overflow-hidden rounded-lg border border-ink-200">
                    {(people ?? []).map(p => (
                      <li key={p.employee_id} className="flex items-center gap-2 px-3 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="font-medium text-ink-900">{p.full_name}</span>
                          <span className="ml-1.5 text-xs text-ink-400">{p.ecode}</span>
                          {p.designation && (
                            <span className="block truncate text-xs text-ink-500">{p.designation}</span>
                          )}
                        </span>
                        {p.template_name ? (
                          // Straight to it: the next thing anybody does
                          // after "which one is he on" is look at it.
                          <button
                            onClick={() => setHunt(p.template_name ?? '')}
                            className="badge shrink-0 bg-violet-100 text-violet-800 hover:bg-violet-200"
                          >
                            {p.template_name}
                          </button>
                        ) : peopleKpis?.get(p.employee_id) ? (
                          <MakeTemplate
                            assignmentId={peopleKpis.get(p.employee_id)!}
                            suggested={p.designation || p.full_name}
                            taken={(templates ?? []).filter(t => t.is_mine).map(t => t.name)}
                            onMade={name => setHunt(name)}
                          />
                        ) : (
                          <span className="shrink-0 text-xs text-ink-400">{peopleKpis ? 'no KPI' : 'no template'}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {hunt.trim() && shown.length === 0 && (people ?? []).length === 0
                && !lookingUp && (
                <EmptyState icon={Search} title="Nothing matches that">
                  No template, and nobody in your team, matches “{hunt.trim()}”.
                </EmptyState>
              )}

              {/*
                Three groups and one format.

                The list used to be organised by who OWNS each template:
                a heading per manager, "theirs to change, yours to use",
                "kept by" on every row — and a separate group for ones
                owned above you that your people are on. The same kind of
                card came out looking two different ways depending on
                where it was written, and the SW admin's question on
                seeing them side by side was why. Ownership is not what a
                manager is choosing by. What matters on this screen is
                whether you can change it, and how many people it
                reaches, and both are on the card.
              */}
              <TemplateGroup
                title="Mine"
                hint="Templates you wrote. Yours to change, rename and hand out."
                icon={Pencil}
                templates={mine}
                items={itemsByTemplate}
                labels={labels}
                preview={preview}
                onPreview={id => setPreview(preview === id ? null : id)}
                onEdit={startFrom}
                onAssign={t => { setConfirmDelete(null); setAssigning(t) }}
                assigningId={assigning?.id ?? null}
                fy={fy}
                onCloseAssign={() => setAssigning(null)}
                // Opening one closes the other: a row asking two questions
                // at once is a row nobody can answer.
                onDelete={t => { setAssigning(null); setConfirmDelete(t) }}
                deleting={confirmDelete}
                deleteBusy={remove.isPending}
                onConfirmDelete={onDelete}
                onCancelDelete={() => setConfirmDelete(null)}
              />

              <TemplateGroup
                title="Your team"
                hint="Written by the people below you, or already on your people. Editing one takes your own version of it — theirs does not change."
                icon={Users}
                templates={team}
                items={itemsByTemplate}
                labels={labels}
                preview={preview}
                onPreview={id => setPreview(preview === id ? null : id)}
                onEdit={startFrom}
                onAssign={setAssigning}
                assigningId={assigning?.id ?? null}
                fy={fy}
                onCloseAssign={() => setAssigning(null)}
              />

              <TemplateGroup
                title="Company"
                hint="HR's, for your job role. Editing one takes your own version of it."
                icon={Building2}
                templates={company}
                items={itemsByTemplate}
                labels={labels}
                preview={preview}
                onPreview={id => setPreview(preview === id ? null : id)}
                onEdit={startFrom}
                onAssign={setAssigning}
                assigningId={assigning?.id ?? null}
                fy={fy}
                onCloseAssign={() => setAssigning(null)}
              />

            </div>
          )}
        </>
      )}

    </div>
  )
}

function TemplateGroup({
  title, hint, icon: Icon, templates, items, labels, preview, onPreview, onEdit,
  onAssign, onDelete, assigningId, fy, onCloseAssign,
  deleting, deleteBusy, onConfirmDelete, onCancelDelete,
}: {
  title: string
  hint: string
  icon: React.ComponentType<{ className?: string }>
  templates: VisibleTemplate[]
  items: Map<string, KpiTemplateItem[]> | undefined
  /** Names as they read in this list, which says whose when two clash. */
  labels: Map<string, string>
  preview: string | null
  onPreview: (id: string) => void
  onEdit: (t: VisibleTemplate) => void
  onAssign?: (t: VisibleTemplate) => void
  onDelete?: (t: VisibleTemplate) => void
  /** Which row has the paste box open, so it opens where it was asked for. */
  assigningId?: string | null
  fy?: string
  onCloseAssign?: () => void
  /** Which row is being asked "remove this?", for the same reason. */
  deleting?: VisibleTemplate | null
  deleteBusy?: boolean
  onConfirmDelete?: () => void
  onCancelDelete?: () => void
}) {
  if (templates.length === 0) return null

  return (
    <section className="space-y-2">
      <div>
        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-800">
          <Icon className="h-4 w-4 text-ink-400" />
          {title}
          <span className="badge bg-ink-100 text-ink-500">{templates.length}</span>
        </h2>
        <p className="mt-0.5 hidden text-xs text-ink-500 sm:block">{hint}</p>
      </div>

      <div className="space-y-2">
        {templates.map(t => {
          const rows = items?.get(t.id) ?? []
          const total = rows.reduce((a, b) => a + (Number(b.weightage) || 0), 0)
          const open = preview === t.id
          return (
            <div key={t.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
                {/* A phone: the name and its counts the full width, the buttons a row under them (the user, 12 Nov). */}
                <button
                  onClick={() => onPreview(t.id)}
                  className="min-w-0 basis-full text-left sm:basis-auto sm:flex-1"
                  aria-expanded={open}
                >
                  {/* Wraps rather than truncates: with two buttons beside
                      it on a narrow screen, "Biomedical Engineer" was
                      being shown as "Biomedical En…". */}
                  <p className="font-medium text-ink-900">
                    {labels.get(t.id) ?? displayTemplateName(t.name)}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-500">
                    <span>{t.item_count} row{Number(t.item_count) === 1 ? '' : 's'}
                    {/* No owner. The group already says whether it is
                        yours; who else wrote it is not something anybody
                        choosing a template acts on. */}
                    {total !== JOB_ROLE_TOTAL && ` · totals ${total}%`}</span>
                  {/*
                    How many people are on it, which is the fact that
                    turns an edit from a correction into an event. Said
                    plainly and only when it is not nought: "0 people" on
                    a template written five minutes ago is noise.
                  */}
                  {Number(t.in_use) > 0 && (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-600">
                      <Users className="h-3 w-3 text-ink-400" />
                      {/* Two numbers when they differ, because they mean
                          different things: an edit reaches all 250, and
                          132 of them are this manager's problem. */}
                      {Number(t.on_my_team) > 0 && Number(t.on_my_team) < Number(t.in_use)
                        ? `${t.on_my_team} of your team · ${t.in_use} in all`
                        : `${t.in_use} ${Number(t.in_use) === 1 ? 'person' : 'people'} on this`}
                    </span>
                  )}
                  </p>
                </button>

                <div className="flex shrink-0 gap-1.5">
                  {onAssign && (
                    <button
                      onClick={() => onAssign(t)}
                      className="btn-primary !px-2.5 !py-1.5 text-xs"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Assign to
                    </button>
                  )}
                  {/*
                      On every template you can see, not only your own.

                      Editing somebody else's does not change theirs: it
                      gives you your own version of it, with your own
                      people on it, and the editor says so before you save
                      (0138).
                  */}
                  <button
                    onClick={() => onEdit(t)}
                    className="btn-secondary !px-2.5 !py-1.5 text-xs"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {t.is_mine ? 'Edit' : 'Edit for my team'}
                  </button>
                  {onDelete && (
                    <button
                      onClick={() => onDelete(t)}
                      className="btn-secondary !px-2.5 !py-1.5 text-xs !text-cyrixRed-700"
                      aria-label={`Remove ${t.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Under the row it belongs to, not at the foot of the
                  page: the panel opened three templates away from the
                  button that opened it, and the first thing anybody did
                  was scroll back up to check which one they had hit. */}
              {assigningId === t.id && fy && onCloseAssign && (
                <div className="border-t border-violet-200 bg-violet-50/40 p-3">
                  <AssignPanel template={t} fy={fy} onClose={onCloseAssign} />
                </div>
              )}

              {deleting?.id === t.id && onConfirmDelete && onCancelDelete && (
                <div className="border-t border-cyrixRed-200 bg-cyrixRed-50/40 p-4">
                  <DeleteConfirm
                    template={t}
                    busy={!!deleteBusy}
                    onConfirm={onConfirmDelete}
                    onCancel={onCancelDelete}
                  />
                </div>
              )}

              {open && (
                <div className="overflow-x-auto border-t border-ink-100">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-ink-200 bg-ink-50 text-left text-xs uppercase tracking-label text-ink-400">
                        <th className="px-4 py-2">KRA</th>
                        <th className="px-4 py-2">KPI</th>
                        <th className="px-4 py-2 text-right">Wt</th>
                        <th className="px-4 py-2 text-right">Target</th>
                        <th className="px-4 py-2">Scoring</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {rows.map(r => (
                        <tr key={r.id}>
                          <td className="px-4 py-2 font-medium text-ink-900">{r.kra}</td>
                          <td className="max-w-md px-4 py-2 text-xs text-ink-500">
                            {r.kpi_description}
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums">{r.weightage}%</td>
                          <td className="px-4 py-2 text-right tabular-nums text-ink-600">
                            {r.target_value ?? '—'}
                          </td>
                          <td className="px-4 py-2 text-xs text-ink-500">
                            {r.scoring_rule.replace(/_/g, ' ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

/**
 * "Remove this template?" — asked inside the row that was clicked.
 *
 * It used to open at the foot of the page, below every group, exactly
 * as Assign to did before it was moved: press the bin on the first
 * template and the question appears three cards away, so the first
 * thing anybody does is scroll to check which one they are about to
 * remove. A question about one thing belongs next to that thing.
 */
function DeleteConfirm({
  template, busy, onConfirm, onCancel,
}: {
  template: VisibleTemplate
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const people = Number(template.in_use)
  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium text-ink-900">
          Remove “{displayTemplateName(template.name)}”?
        </p>
        <p className="mt-0.5 text-sm text-ink-500">
          It disappears from every list, yours included.
          {people > 0
            ? ` The ${people} ${people === 1
                ? 'person on it keeps their KPI' : 'people on it keep their KPIs'}`
              + ' exactly as they are — a template is copied onto somebody when'
              + ' it is applied, and taking it away does not take that back.'
            : ' Nobody is on it.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={onConfirm} disabled={busy} className="btn-danger">
          {busy && <Spinner className="h-4 w-4" />}
          Remove it
        </button>
        <button onClick={onCancel} disabled={busy} className="btn-secondary">
          Cancel
        </button>
      </div>
    </div>
  )
}

/**
 * Handing a template to a list of people.
 *
 * A paste box rather than a picker of checkboxes, because the list
 * already exists somewhere else: in a WhatsApp message, a column of an
 * Excel sheet, an email from HR. Twelve codes pasted in one go is the
 * whole job; twelve checkboxes hunted down a list of two hundred is
 * somebody's afternoon.
 *
 * Separators are not the person's problem — commas, spaces, newlines,
 * tabs, semicolons, any mixture — and the prefix is kept because E, CT
 * and FTC are all real codes.
 *
 * What comes back is per code, never a single failure. A list of twenty
 * with one typo in it assigns nineteen and says which one was wrong,
 * because the alternative is somebody re-pasting the whole list to find
 * out.
 */
function AssignPanel({
  template, fy, onClose,
}: {
  template: VisibleTemplate
  fy: string
  onClose: () => void
}) {
  const apply = useApplyTemplate()
  const [pasted, setPasted] = useState('')
  const [reach, setReach] = useState<TemplateReach>('forward')
  const [out, setOut] = useState<AssignOutcome | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const codes = useMemo(() => parseEcodes(pasted), [pasted])

  // Find somebody in the team by name or code, here in the panel (the user, 4 Nov).
  const { data: people } = useTeamSubtree(fy, currentReportingMonth(), null)
  const [find, setFind] = useState('')
  const found = useMemo(() => {
    const q = find.trim().toLowerCase()
    if (!q) return []
    const have = new Set(codes.map(c => c.toUpperCase()))
    return (people ?? [])
      .filter(p => !have.has(p.ecode.toUpperCase())
        && (p.full_name.toLowerCase().includes(q) || p.ecode.toLowerCase().includes(q)))
      .slice(0, 8)
  }, [find, people, codes])
  const add = (code: string) => {
    setPasted(t => (t.trim() ? t.replace(/[\s,;]*$/, '') + ', ' : '') + code)
    setFind('')
  }

  const run = async () => {
    setError(null)
    try {
      setOut(await apply.mutateAsync({ templateId: template.id, codes, fy, reach }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign that.')
    }
  }

  const kept = (out?.results ?? []).filter(r => r.status !== 'skipped')
  const missed = (out?.results ?? []).filter(r => r.status === 'skipped')
  const filed = kept.reduce((a, r) => a + (r.filed_months ?? 0), 0)

  return (
    <div className="card space-y-3 border-violet-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-ink-900">
            Assign “{template.name}” to your team
          </p>
          <p className="mt-0.5 text-sm text-ink-500">
            Paste their employee codes — commas, spaces or one per line, it
            does not matter.
          </p>
        </div>
        <button onClick={onClose} className="btn-icon shrink-0" aria-label="Close">
          <X className="h-4 w-4" />
        </button>
      </div>

      {!out && (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              className="input pl-9"
              value={find}
              onChange={e => setFind(e.target.value)}
              placeholder="Search by name or code"
              aria-label="Search your team"
            />
          </div>
          {found.length > 0 && (
            <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-200">
              {found.map(p => (
                <li key={p.employee_id}>
                  <button type="button" onClick={() => add(p.ecode)}
                    className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-violet-50">
                    <Plus className="h-4 w-4 shrink-0 text-violet-600" />
                    <span className="min-w-0 flex-1 truncate text-sm text-ink-900">{p.full_name}</span>
                    <span className="shrink-0 font-mono text-xs text-ink-500">{p.ecode}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {find.trim() !== '' && found.length === 0 && people && (
            <p className="text-sm text-ink-500">Nobody in your team matches.</p>
          )}
          <textarea
            className="input min-h-24 font-mono text-sm"
            value={pasted}
            onChange={e => setPasted(e.target.value)}
            placeholder={'E1234, CT616\nFTC23'}
            aria-label="Employee codes"
          />
          {/* Only matters for the ones who already have a KPI — a new
              joiner has no month to reach back into — and a mixed list
              is the normal case, so it is always asked. */}
          <ReachChoice value={reach} onChange={setReach} name={`reach-${template.id}`} />
          {confirming && (
            <ReachConfirm
              reach={reach}
              who={`${codes.length} ${codes.length === 1 ? 'person' : 'people'}`}
              busy={apply.isPending}
              onConfirm={() => { setConfirming(false); void run() }}
              onCancel={() => setConfirming(false)}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setConfirming(true)}
              disabled={codes.length === 0 || apply.isPending}
              className="btn-primary"
            >
              {apply.isPending ? <Spinner className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {codes.length === 0
                ? 'Paste some codes'
                : `Assign to ${codes.length} ${codes.length === 1 ? 'person' : 'people'}`}
            </button>
            <button onClick={onClose} className="btn-secondary">Cancel</button>
            {codes.length > 0 && (
              <span className="text-xs text-ink-400">
                {codes.slice(0, 6).join(', ')}{codes.length > 6 && ` +${codes.length - 6} more`}
              </span>
            )}
          </div>
          {/* Said before pressing, not after: this is live the moment it
              runs, and a manager assigning to their own team is the
              person who would have approved it anyway. */}
          <p className="text-xs text-ink-400">
            Their KPI goes live straight away — no second approval, since it
            would be yours to give. Months already filed keep the KPI they
            were assessed on.
          </p>
        </>
      )}

      {error && <Alert kind="error">{error}</Alert>}

      {out && (
        <div className="space-y-3">
          <p className="text-sm text-ink-700">
            <span className="font-medium text-ink-900">{out.assigned}</span>
            {out.assigned === 1 ? ' person is' : ' people are'} on “{out.template}”
            {out.skipped > 0 && `, ${out.skipped} skipped`}.
            {filed > 0 && ` ${filed} month${filed === 1 ? '' : 's'} already filed kept what ${
              kept.length === 1 ? 'it' : 'they'} were assessed on.`}
          </p>

          {kept.length > 0 && (
            <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
              {kept.map(r => (
                <li key={r.code} className="flex items-center gap-2 px-3 py-2 text-sm">
                  {r.status === 'assigned'
                    ? <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                    : <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />}
                  <span className="min-w-0 flex-1 truncate text-ink-800">
                    {r.name ?? r.code}
                    <span className="ml-1.5 text-xs text-ink-400">{r.code}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-ink-500">
                    {r.detail ?? (
                      <>
                        {r.was === 'new' ? 'new KPI' : 'replaced'}
                        {r.replaced && ` “${r.replaced}”`}
                        {' · from '}{r.starts_from}
                        {Number(r.kept_own_rows) > 0 && (
                          <span className="block text-amber-700">
                            {r.kept_own_rows} filed month
                            {Number(r.kept_own_rows) === 1 ? '' : 's'} kept its own rows
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {missed.length > 0 && (
            <ul className="divide-y divide-cyrixRed-100 rounded-lg border border-cyrixRed-200 bg-cyrixRed-50/40">
              {missed.map(r => (
                <li key={r.code} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <X className="h-4 w-4 shrink-0 text-cyrixRed-600" />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-800">
                    {r.code}
                  </span>
                  <span className="shrink-0 text-xs text-cyrixRed-700">{r.detail}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setOut(null); setPasted('') }} className="btn-secondary">
              Assign to more
            </button>
            <button onClick={onClose} className="btn-primary">Done</button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Writing one.
 *
 * Deliberately narrower than the KPI setup form: no alternatives, no
 * rule tester, no ESMS question. Those are decisions about one person's
 * year, and a template is not one person's year — it is the shape their
 * year starts from.
 */
function TemplateEditor({
  fy, initial, existing, sources, onCancel, onSaved,
}: {
  fy: string
  initial: {
    id: string | null
    name: string
    rows: Draft[]
    inUse?: number
    /** Who keeps it, when it is somebody else's. Null for your own. */
    keeper?: string | null
    onMyTeam?: number
  }
  existing: Array<{ id: string; name: string; rows: ComparableRow[] }>
  /** Templates a NEW one may start from. Ignored when editing. */
  sources: Array<{ id: string; name: string; keeper: string | null; items: KpiTemplateItem[] }>
  onCancel: () => void
  /** The whole sentence to show, which depends on what saving did. */
  onSaved: (message: string) => void
}) {
  const [startedFrom, setStartedFrom] = useState('')
  const save = useSaveTemplate()
  const push = usePushTemplate()
  const { data: rules } = useScoringRules()
  const [name, setName] = useState(initial.name)
  const [rows, setRows] = useState<Draft[]>(initial.rows)
  const [error, setError] = useState<string | null>(null)
  /*
    Editing something people are already carrying is a different act
    from writing a new one, and it asks a question first.

    Nought here covers both the new template and the one nobody has
    taken yet, and neither needs asking: there is no month on the other
    end of it.
  */
  const inUse = Number(initial.inUse ?? 0)
  /*
    Somebody else's, which you can change for your own team without
    changing theirs (0138). Saving it goes through the same door as a
    push whether or not anybody is on it, because the door is what knows
    to take your own version of it.
  */
  const keeper = initial.keeper ?? null
  const onMyTeam = Number(initial.onMyTeam ?? 0)
  const [reach, setReach] = useState<TemplateReach>('forward')
  const [asking, setAsking] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const askRef = useRef<HTMLDivElement>(null)
  // The question is taller than the button row it replaces, so the part
  // with the choices in it can open below the fold. Brought into view —
  // "nearest", so a screen that already shows it does not jump.
  useEffect(() => {
    if (!asking) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    askRef.current?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
  }, [asking])
  /** Set once the manager has been shown the duplicate and pressed on. */
  const [dupAccepted, setDupAccepted] = useState(false)

  const total = rows.reduce((a, b) => a + (Number(b.weightage) || 0), 0)
  const named = rows.filter(r => r.kra.trim() !== '')

  const duplicate = useMemo(
    () => findDuplicate(rows, existing, initial.id),
    [rows, existing, initial.id],
  )

  const update = (key: string, patch: Partial<Draft>) =>
    setRows(rows.map(r => (r._key === key ? { ...r, ...patch } : r)))

  /** The rows, in the shape both the save and the push RPCs take. */
  const payload = () =>
    named.map(({ _key, _inferred, section, sort_order, ...r }) => {
      void _key; void _inferred; void section; void sort_order
      return {
        ...r,
        kpi_description: r.kpi_description?.trim() || null,
        alternates: r.alternates.filter(a => a.kra.trim() !== ''),
      }
    })

  const onSave = async () => {
    setError(null)
    if (duplicate && !dupAccepted) { setDupAccepted(true); return }

    // People on it: ask how far the change goes before it goes anywhere.
    if (inUse > 0 && initial.id && !asking) { setAsking(true); return }

    if (initial.id && (inUse > 0 || keeper)) {
      try {
        const out = await push.mutateAsync({
          templateId: initial.id, name, rows: payload(), reach,
        })
        const shown = name.trim()
        const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
        onSaved(
          out.merged
            // Nothing to explain about rows here: they are identical, which
            // is the only way this happens at all.
            ? `Your rows came out exactly the same as ${keeper ?? 'the original'}'s `
              + `“${shown}”, so the two are one template again — your people `
              + 'are on theirs, and nobody’s KPI changed.'
            : out.forked
              ? `Saved your own “${shown}”. `
                + (Number(out.moved ?? 0) > 0
                  ? `${people(Number(out.moved))} of your team moved onto it, and `
                  : '')
                + `${keeper ?? 'the manager who keeps it'}'s copy has not changed.`
              : `Saved “${shown}” — ${people(out.people)}, `
                + `${out.months} month${out.months === 1 ? '' : 's'} updated. `
                + 'Your manager has been told.',
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save that change.')
      }
      return
    }

    try {
      await save.mutateAsync({
        name,
        fy,
        templateId: initial.id,
        // Blank alternatives are dropped rather than saved: one with no
        // KRA is a row nobody can pick in a month, and it would come
        // back as a choice on every KPI made from this.
        rows: payload(),
      })
      /*
        Not "everybody below you" — that is exactly backwards under the
        rule in 0125. Your own reportees see what is under YOU; your
        template is visible to the people beside you and the levels
        above. The way it reaches your own team is that you assign it.
      */
      onSaved(
        `Saved “${name.trim()}”. Hand it to your own team with Assign to — `
        + 'your colleagues at the same level, and the managers above you, '
        + 'can also start from it.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that template.')
    }
  }

  return (
    <div className="space-y-4">
      {/*
        Said before anything is typed, not after it is saved: what happens
        to a template that is not yours is the one thing somebody editing
        it needs to know first.
      */}
      {keeper && (
        <div className="flex gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
          <div className="text-ink-600">
            <p className="font-medium text-ink-900">
              This one is kept by {keeper}
            </p>
            <p className="mt-1">
              Saving takes your own version of it, with the same name.{' '}
              {keeper}’s is not changed, and neither is anybody on it
              {onMyTeam > 0
                ? ` apart from the ${onMyTeam} of your own team, who move onto yours.`
                : '.'}
            </p>
            <p className="mt-1.5">
              Save it again with the same rows as theirs and the two merge
              back into one — the name stops saying whose.
            </p>
          </div>
        </div>
      )}

      <div className="card space-y-3 p-4">
        {/*
          Start from another template — on a new one only.

          This replaced "Copy to mine" on every row of the list, which
          put a copy button beside templates nobody wanted a copy of. The
          one moment somebody wants somebody else's rows is when they sit
          down to write a new template, so that is where it is: pick one,
          its rows arrive below, change what differs and add what is
          missing.
        */}
        {initial.id === null && sources.length > 0 && (
          <div>
            <label htmlFor="tpl-source" className="label">Start from</label>
            <select
              id="tpl-source"
              className="input max-w-sm"
              value={startedFrom}
              onChange={e => {
                const id = e.target.value
                setStartedFrom(id)
                const src = sources.find(x => x.id === id)
                setRows(src && src.items.length > 0
                  ? src.items.map(fromItem)
                  : [blankRow(1)])
                setDupAccepted(false)
              }}
            >
              <option value="">A blank template</option>
              {sources.map(src => (
                <option key={src.id} value={src.id}>
                  {displayTemplateName(src.name)}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-ink-500">
              Its rows replace the ones below. Change what differs, add what is
              missing, and give it its own name.
            </p>
          </div>
        )}

        <div>
          <label htmlFor="tpl-name" className="label">Template name</label>
          <input
            id="tpl-name"
            className="input max-w-sm border-violet-700 font-medium shadow-[0_0_0_3px_rgb(var(--violet-700)/0.14)] focus:border-violet-700"
            value={name}
            onChange={e => setName(e.target.value.slice(0, 60))}
            placeholder="e.g. Service Engineer"
            autoFocus
          />
          <p className="mt-1.5 text-xs text-ink-500">
            What your team will see in the dropdown, next to your name. Name it
            after the job rather than the person — “Service Engineer”, not
            “Rahul's KPI”.
          </p>
        </div>
      </div>


      {/* Shown while it is still avoidable, and it does not block: two
          teams genuinely running the same KPI under different names is a
          real thing, and the manager is the one who knows whether this is
          that or a slip. */}
      {duplicate && (
        <Alert kind="warning" title={`These are the same rows as “${duplicate.name}”`}>
          Every KRA, weightage and scoring rule matches a template that already
          exists — only the targets differ, and those are set per person
          anyway. Use “{duplicate.name}” instead unless this really is a
          separate one.
        </Alert>
      )}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-ink-200 bg-ink-50 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-ink-800">
            Job Role rows <span className="font-normal text-ink-500">— {JOB_ROLE_TOTAL}%</span>
          </h3>
          <span className={clsx(
            'badge',
            total === JOB_ROLE_TOTAL
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-amber-100 text-amber-800',
          )}>
            {total}% of {JOB_ROLE_TOTAL}%
          </span>
        </div>

        {/* The same editor the setup form uses, so a template can say
            everything a KPI can — including the alternatives a row
            measures in some months, and the calculator for checking a
            scoring rule does what its name suggests. */}
        <div className="divide-y divide-ink-100">
          {rows.map((row, i) => (
            <RowEditor
              key={row._key}
              row={row}
              index={i + 1}
              rules={(rules ?? []).filter(r => r.is_selectable)}
              onChange={patch => update(row._key, patch)}
              onRemove={() => setRows(rows.filter(r => r._key !== row._key))}
            />
          ))}
        </div>

        <button
          onClick={() => setRows([...rows, blankRow(rows.length + 1)])}
          className="flex w-full items-center justify-center gap-1.5 border-t border-ink-100 py-2.5 text-sm font-medium text-ink-900 hover:bg-ink-50"
        >
          <Plus className="h-4 w-4" /> Add a row
        </button>
      </div>

      {/* A warning rather than a block. Whoever uses this template still
          has to reach 80% before they can submit, and a template that is
          most of the way there is a better start than none. */}
      {named.length > 0 && total !== JOB_ROLE_TOTAL && (
        <Alert kind="info">
          These rows total {total}%, and a KPI has to reach {JOB_ROLE_TOTAL}% before
          it can be submitted. You can still save it — whoever uses it will be
          asked to make up the difference.
        </Alert>
      )}

      {/*
        Everything the save button says back, said where the save button is.

        The "how far back" question, the error and the "press Save again"
        note all used to open at the top of the editor — above rows that
        run to several screens — so pressing Save at the bottom appeared
        to do nothing until you scrolled back up to find out what it had
        asked. They are answers to this button, so they live beside it.
      */}
      {error && <Alert kind="error">{error}</Alert>}

      {asking ? (
        // In place of the Save and Cancel row, not as well as it: one save
        // button on screen at a time, and this one says what it will do.
        <div ref={askRef} className="card space-y-3 border-violet-300 p-4">
          <div>
            <p className="font-medium text-ink-900">
              {inUse} {inUse === 1 ? 'person is' : 'people are'} on this template
            </p>
            <p className="mt-0.5 text-sm text-ink-500">
              Changing a weightage here changes their year. Your manager is told
              either way — they see the change and how many people it moved.
            </p>
          </div>
          <ReachChoice value={reach} onChange={setReach} name="reach-edit" />
          {confirming && (
            <ReachConfirm
              reach={reach}
              who={`${inUse} ${inUse === 1 ? 'person' : 'people'} on this template`}
              busy={push.isPending}
              onConfirm={() => { setConfirming(false); void onSave() }}
              onCancel={() => setConfirming(false)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setConfirming(true)} disabled={push.isPending} className="btn-primary">
              {push.isPending ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              Save and apply
            </button>
            <button
              onClick={() => setAsking(false)}
              disabled={push.isPending}
              className="btn-secondary"
            >
              Back to the rows
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onSave}
            disabled={!name.trim() || named.length === 0 || save.isPending}
            className="btn-primary"
          >
            {save.isPending ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {initial.id ? 'Save changes' : 'Save template'}
          </button>
          <button onClick={onCancel} className="btn-secondary">
            <X className="h-4 w-4" /> Cancel
          </button>
          {!name.trim() && (
            <span className="text-xs text-ink-400">Give it a name first.</span>
          )}
          {duplicate && dupAccepted && (
            <span className="text-xs font-medium text-amber-700">
              Same rows as “{displayTemplateName(duplicate.name)}” — press Save again to keep it anyway.
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Make a template from a person's own KPI (the user, 28 Nov): their Job Role rows become a template of the caller's,
 * and they are linked to it, so Assign to can hand it to anybody else in the team.
 */
function MakeTemplate({ assignmentId, suggested, taken, onMade }: {
  assignmentId: string
  suggested: string
  taken: string[]
  onMade: (name: string) => void
}) {
  const make = useTemplateFromAssignment()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [failed, setFailed] = useState('')
  const run = async () => {
    if (!name.trim()) { setFailed('Write a name'); return }
    setFailed('')
    try {
      await make.mutateAsync({ assignmentId, name: name.trim() })
      setOpen(false)
      onMade(name.trim())
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'Could not make that template.')
    }
  }
  return (
    <>
      <button
        type="button"
        className="btn-secondary shrink-0 !px-2.5 !py-1 text-xs"
        onClick={() => { setFailed(''); setName(freeName(suggested, taken)); setOpen(true) }}
      >
        <FileSpreadsheet className="h-3.5 w-3.5" /> Make a template
      </button>
      {open && (
        <Dialog title="Make a template" icon={<FileSpreadsheet className="h-5 w-5 text-cyrixRed-600" />} onClose={() => { if (!make.isPending) setOpen(false) }}>
          <label className="label" htmlFor={`mk-${assignmentId}`}>Template name</label>
          <input
            id={`mk-${assignmentId}`}
            className="input"
            value={name}
            onChange={e => { setName(e.target.value.slice(0, 60)); setFailed('') }}
            placeholder="e.g. Service Engineer"
            autoFocus
          />
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button type="button" className="btn-secondary" disabled={make.isPending} onClick={() => setOpen(false)}>Cancel</button>
            <button type="button" className="btn-primary" disabled={make.isPending} onClick={() => void run()}>
              {make.isPending ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Make it
            </button>
          </div>
          {failed && <p role="alert" className="mt-2 text-sm font-medium text-cyrixRed-700">{failed}</p>}
        </Dialog>
      )}
    </>
  )
}
