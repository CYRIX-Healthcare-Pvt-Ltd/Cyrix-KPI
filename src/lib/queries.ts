import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase, friendlyError } from './supabase'
import { fyForDate } from './fy'
import { notifyHr } from './notifyHr'
import type {
  Employee, KpiAssignment, KpiAssignmentItem, KpiSubmission, KpiSubmissionItem,
  CoreValueDefinition, CoreValueRating, CorePartRating, KpiTemplate, KpiTemplateItem,
  ScoringRuleMeta, AnnualSummary, JobRole, KpiRowDefinition,
  OrgKpiStatusRow, OrgKpiStatusAllRow, ManagerCompletionRow, ManagerTatRow, KraAttainmentRow,
  WeakAreaRow, TmRemovalRequest, DeletionRequest, RevisionRequest, RecordRequest,
  ManagerMonthStatusRow, KpiReportRow, NotificationRow, KpiRanking,
  ScoreQuery, ScoreQueryPoint, ScoreQueryState, ScoreQueryKind,
  KraBenchmarkRow, SupportTicket, SupportDesk, DeskTicket, VisibleTemplate,
} from '@/types/db'
import type { TemplateRowInput } from './templates'
import { corePoints } from './scoring'

/** Unwraps a PostgREST result, turning its error into a readable message. */
async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(friendlyError(error))
  return data as T
}

/**
 * Everything downstream of a submission changing state.
 *
 * Scoring a month moves a number that is read in six other places — the
 * nav badge, the team grid, the analysis pages, the year average. Listing
 * them here rather than at each call site is why the badge kept showing
 * work that was already done.
 */
const SUBMISSION_DEPENDENTS = [
  'submission', 'submission_by_id', 'team', 'team_submissions', 'history',
  'pending_counts', 'annual', 'kra_attainment', 'weak_areas',
  'org_kpi_status', 'manager_completion', 'manager_tat', 'notifications',
]

function invalidateSubmissionViews(qc: ReturnType<typeof useQueryClient>) {
  for (const key of SUBMISSION_DEPENDENTS) {
    qc.invalidateQueries({ queryKey: [key] })
  }
}

export const currentFy = () => fyForDate(new Date())

// ---------------------------------------------------------------------
// Reference data — effectively static for a session.
// ---------------------------------------------------------------------
export function useScoringRules() {
  return useQuery({
    queryKey: ['scoring_rules'],
    staleTime: Infinity,
    queryFn: () =>
      unwrap<ScoringRuleMeta[]>(
        supabase.from('scoring_rules').select('*').order('sort_order'),
      ),
  })
}

export function useCoreValues() {
  return useQuery({
    queryKey: ['core_values'],
    staleTime: Infinity,
    queryFn: () =>
      unwrap<CoreValueDefinition[]>(
        supabase.from('core_value_definitions').select('*')
          .eq('is_active', true).order('sort_order'),
      ),
  })
}

export function useJobRoles() {
  return useQuery({
    queryKey: ['job_roles'],
    staleTime: Infinity,
    queryFn: () =>
      unwrap<JobRole[]>(
        supabase.from('job_roles').select('*').eq('is_active', true).order('name'),
      ),
  })
}

export function useTemplatesForRole(jobRoleId: string | null | undefined, fy: string) {
  return useQuery({
    enabled: !!jobRoleId,
    queryKey: ['templates', jobRoleId, fy],
    queryFn: async () => {
      const tpls = await unwrap<KpiTemplate[]>(
        supabase.from('kpi_templates').select('*')
          .eq('job_role_id', jobRoleId!).eq('financial_year', fy)
          .eq('status', 'active').order('version', { ascending: false }),
      )
      if (tpls.length === 0) return { template: null, items: [] as KpiTemplateItem[] }
      const items = await unwrap<KpiTemplateItem[]>(
        supabase.from('kpi_template_items').select('*')
          .eq('template_id', tpls[0].id).order('sort_order'),
      )
      return { template: tpls[0], items }
    },
  })
}

/**
 * Every template this person may start from — their line's and HR's.
 *
 * The row policy on kpi_templates lets anybody read any of them, which is
 * right for a table of job descriptions and useless for a dropdown: what
 * belongs in the list is what the reader's own reporting line has agreed.
 * visible_kpi_templates (migration 0093) walks up from the caller and
 * answers exactly that.
 */
/**
 * @param withManager  Also the templates the caller's DIRECT manager keeps
 *   — migration 0132. Only the person's own KPI setup screen asks for it:
 *   it is the one place a new joiner starts from what their manager
 *   wrote. The Team templates screen leaves it off.
 */
export function useVisibleTemplates(fy: string, enabled = true, withManager = false) {
  return useQuery({
    enabled,
    // Its own cache entry, or the setup screen and the templates screen
    // would hand each other a list built for the other one.
    queryKey: ['visible_templates', fy, withManager],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('visible_kpi_templates', {
        p_fy: fy, p_with_manager: withManager,
      })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as VisibleTemplate[]
    },
  })
}

/**
 * The rows behind a set of templates, in one round trip.
 *
 * Every screen that offers templates needs all of their rows, not one
 * template's: the picker previews whichever is highlighted, and the
 * editor compares a draft against every other template to catch a
 * duplicate. A query per template would be one request per entry in a
 * dropdown.
 */
export function useTemplateItems(ids: string[] | undefined) {
  const key = [...(ids ?? [])].sort().join(',')
  return useQuery({
    enabled: !!ids && ids.length > 0,
    queryKey: ['template_items', key],
    queryFn: async () => {
      const rows = await unwrap<KpiTemplateItem[]>(
        supabase.from('kpi_template_items').select('*')
          .in('template_id', ids!).order('sort_order'),
      )
      const byTemplate = new Map<string, KpiTemplateItem[]>()
      for (const r of rows) {
        const list = byTemplate.get(r.template_id) ?? []
        list.push(r)
        byTemplate.set(r.template_id, list)
      }
      return byTemplate
    },
  })
}

export function useSaveTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      name: string
      fy: string
      rows: TemplateRowInput[]
      /** Set when editing an existing one; null creates a new one. */
      templateId?: string | null
    }) => {
      const { data, error } = await supabase.rpc('save_team_template', {
        p_name: args.name,
        p_fy: args.fy,
        p_rows: args.rows,
        p_template_id: args.templateId ?? null,
      })
      if (error) throw new Error(friendlyError(error))
      return data as string
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visible_templates'] })
      qc.invalidateQueries({ queryKey: ['template_items'] })
    },
  })
}

/** Keeps the rows a manager has just agreed, as a template. */
export function useTemplateFromAssignment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { assignmentId: string; name: string }) => {
      const { data, error } = await supabase.rpc('template_from_assignment', {
        p_assignment_id: args.assignmentId, p_name: args.name,
      })
      if (error) throw new Error(friendlyError(error))
      return data as string
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visible_templates'] })
      qc.invalidateQueries({ queryKey: ['template_items'] })
      qc.invalidateQueries({ queryKey: ['team_member_templates'] })
      qc.invalidateQueries({ queryKey: ['people_kpis'] })
    },
  })
}

/**
 * The KPI (approved, or waiting for approval) of each person in a short list, by employee id — for Make a template on
 * a person whose KPI was not started from one (the user, 28 Nov: Vysakh could not hand E1112's KPI to E2491).
 */
export function usePeopleKpis(employeeIds: string[], fy: string) {
  return useQuery({
    enabled: employeeIds.length > 0,
    queryKey: ['people_kpis', fy, [...employeeIds].sort().join(',')],
    queryFn: async () => {
      const { data, error } = await supabase.from('kpi_assignments').select('id,employee_id')
        .in('employee_id', employeeIds).eq('financial_year', fy).in('status', ['active', 'pending_approval'])
      if (error) throw new Error(friendlyError(error))
      return new Map((data ?? []).map(r => [r.employee_id as string, r.id as string]))
    },
  })
}

export function useDeleteTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (templateId: string) => {
      // Straight through the row policy rather than a function: it allows
      // exactly the rows this is allowed to remove, and the items go with
      // the template on the cascade 0002 put there.
      const { error } = await supabase.from('kpi_templates').delete().eq('id', templateId)
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visible_templates'] })
      qc.invalidateQueries({ queryKey: ['template_items'] })
    },
  })
}

// ---------------------------------------------------------------------
// Assignments — a person's KPI structure for a year
// ---------------------------------------------------------------------
export function useMyAssignment(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['assignment', employeeId, fy],
    queryFn: async () => {
      const rows = await unwrap<KpiAssignment[]>(
        supabase.from('kpi_assignments').select('*')
          .eq('employee_id', employeeId!).eq('financial_year', fy)
          .in('status', ['draft', 'pending_approval', 'active', 'rejected'])
          .order('created_at', { ascending: false }).limit(1),
      )
      const assignment = rows[0] ?? null
      if (!assignment) {
        return { assignment: null, items: [] as KpiAssignmentItem[], templateName: null }
      }
      const items = await unwrap<KpiAssignmentItem[]>(
        supabase.from('kpi_assignment_items').select('*')
          .eq('assignment_id', assignment.id).order('sort_order'),
      )
      /*
        Which template this KPI came from, if it came from one.

        A second small query rather than an embed: source_template_id can
        point at a template that has since been archived, and an inner
        join would then hide the whole assignment. The name is a caption,
        so its absence must cost nothing.
      */
      let templateName: string | null = null
      if (assignment.source_template_id) {
        const { data } = await supabase.from('kpi_templates')
          .select('name').eq('id', assignment.source_template_id).maybeSingle()
        templateName = (data as { name: string } | null)?.name ?? null
      }
      return { assignment, items, templateName }
    },
  })
}

/** Replaces an assignment's rows wholesale — used by the Excel import. */
export function useSaveAssignmentRows() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      employeeId: string
      fy: string
      /** Alternates ride along on the row — see migration 0040. */
      rows: Array<KpiRowDefinition & { alternates?: unknown[] }>
      sourceTemplateId?: string | null
      existingAssignmentId?: string | null
      /** Does this person carry the ESMS obligation? */
      esms: boolean
      /**
       * The month this KPI begins, stamped on at creation.
       *
       * Not left for set_kpi_start to fill in a moment later, because
       * this mutation refreshes every screen when it lands: an
       * assignment that exists for one round trip with no start month is
       * a real answer to "does anyone still need to be asked", and the
       * prompt in the Shell would rightly appear — for the second it
       * took the next call to finish, in front of the person who had
       * just answered the question on the form.
       *
       * set_kpi_start still runs afterwards. It owns the validation and
       * the audit entry; this only closes the window.
       */
      startsFrom?: string | null
    }) => {
      let assignmentId = args.existingAssignmentId ?? null

      if (!assignmentId) {
        const created = await unwrap<KpiAssignment[]>(
          supabase.from('kpi_assignments').insert({
            employee_id: args.employeeId,
            financial_year: args.fy,
            source_template_id: args.sourceTemplateId ?? null,
            status: 'draft',
            starts_from: args.startsFrom ?? null,
          }).select(),
        )
        assignmentId = created[0].id
      }

      /*
        Full replace, so the saved grid is exactly the one that was
        reviewed: the new rows go in, and only then do the old ones come
        out.

        Named columns rather than the row as it arrived. A row read back
        from the database still carries its id, a row added on the form has
        none, and sent together supabase-js fills the missing id with an
        explicit null. That insert failed with "null value in column id"
        after the delete had already run, and emptied a sent-back KPI.
        Fresh ids throughout: the old rows are removed on every save, so
        nothing could go on pointing at them anyway.
      */
      const fresh = args.rows.length === 0 ? [] : await unwrap<Array<{ id: string }>>(
        supabase.from('kpi_assignment_items').insert(
          args.rows.map(r => ({
            assignment_id: assignmentId,
            section: r.section,
            kra: r.kra,
            kpi_description: r.kpi_description,
            weightage: r.weightage,
            target_value: r.target_value,
            target_unit: r.target_unit,
            scoring_rule: r.scoring_rule,
            rule_params: r.rule_params,
            sort_order: r.sort_order,
            alternates: r.alternates ?? [],
          })),
        ).select('id'),
      )

      let stale = supabase.from('kpi_assignment_items')
        .delete().eq('assignment_id', assignmentId)
      if (fresh.length > 0) stale = stale.not('id', 'in', `(${fresh.map(r => r.id).join(',')})`)
      const del = await stale
      /*
        If the old rows will not go, the new ones do instead, so a save that
        fails leaves the KPI exactly as it was. Without this every failed try
        left one more copy of every row behind — Ammu Gopan's KPI had eleven
        of each by 5 Oct, from a finalised month refusing to let go of its
        rows (fixed in 0142).
      */
      if (del.error) {
        if (fresh.length > 0) {
          await supabase.from('kpi_assignment_items').delete().in('id', fresh.map(r => r.id))
        }
        throw new Error(friendlyError(del.error))
      }

      // Core values and ESMS are identical for everyone who has them, so
      // the system owns those rows rather than the team member. Stamped
      // on here so a saved draft is already complete.
      //
      // One call for both, because they are one decision: ESMS takes its
      // 5% out of the core values block, and set_esms restamps core
      // values at whatever it is left with. Setting them separately is
      // how you get an assignment totalling 105%.
      const { error: stdError } = await supabase.rpc('set_esms', {
        p_assignment_id: assignmentId,
        p_enabled: args.esms,
      })
      if (stdError) throw new Error(friendlyError(stdError))

      return assignmentId
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['assignment'] }),
  })
}

/**
 * Manager tweaks to a KPI awaiting their approval. RLS already permits a
 * manager to edit their report's rows while the assignment is pending, so
 * small corrections don't need a full send-back-and-resubmit round trip.
 */
export function useEditAssignmentItem() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      itemId: string
      patch: Partial<Pick<KpiAssignmentItem,
        'kra' | 'kpi_description' | 'weightage' | 'target_value'
        // rule_params carries the % a penalty row takes off the total,
        // which is as much the manager's to correct as the target is —
        // and more consequential, since it comes off the whole score.
        | 'scoring_rule' | 'rule_params' | 'alternates'>>
    }) => {
      const { error } = await supabase
        .from('kpi_assignment_items').update(args.patch).eq('id', args.itemId)
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['approval_items'] })
      qc.invalidateQueries({ queryKey: ['assignment'] })
    },
  })
}

/** This month's target only — the annual KPI baseline is untouched. */
export function useSaveMonthlyTarget() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { itemId: string; target: number | null }) => {
      const { error } = await supabase
        .from('kpi_submission_items')
        .update({ target_value: args.target })
        .eq('id', args.itemId)
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['submission'] })
      qc.invalidateQueries({ queryKey: ['submission_by_id'] })
    },
  })
}

/**
 * Switches one month's row to one of its alternatives, or back.
 *
 * An RPC because the guard freezes the KRA and the scoring rule for the
 * year — correctly, since those are the agreed contract. This is not a
 * new definition, it is a choice between definitions already approved,
 * and the server is where that difference can actually be checked.
 */
export function useUseAlternate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { itemId: string; alternateId: string | null }) => {
      const { error } = await supabase.rpc('use_alternate', {
        p_item_id: args.itemId,
        p_alternate_id: args.alternateId,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['submission'] })
      qc.invalidateQueries({ queryKey: ['submission_by_id'] })
    },
  })
}

/**
 * How far back a change reaches — migration 0126, one vocabulary for
 * assigning and for pushing an edit.
 *
 *   forward  open months take the new rows; filed months keep what they
 *            were assessed on
 *   keep     every month takes them, and what was typed survives
 *            wherever the KRA survives
 *   clean    every month takes them with nothing filled in
 */
export type TemplateReach = 'forward' | 'keep' | 'clean'

export interface AssignResult {
  code: string
  name?: string
  status: 'assigned' | 'assigned_with_warning' | 'skipped'
  detail?: string | null
  /** Whether they had a KPI before this. A mixed list is the normal case. */
  was?: 'new' | 'replaced'
  /** The template they were on, when it was a different one. */
  replaced?: string | null
  starts_from?: string
  filed_months?: number
  /** Filed months left holding rows this KPI no longer carries. */
  kept_own_rows?: number
}

export interface AssignOutcome {
  financial_year: string
  template: string
  mode: TemplateReach
  assigned: number
  skipped: number
  results: AssignResult[]
}

export interface PushOutcome {
  template: string
  mode: TemplateReach | 'template_only'
  /** How many people it reached. Nought when only the template moved. */
  people: number
  months: number
  /**
   * True when the template was somebody else's, so this saved your own
   * version of it rather than changing theirs (0138).
   */
  forked?: boolean
  /** People of yours who moved from their template onto your version. */
  moved?: number
  /**
   * Set when your rows came out identical to the template they came
   * from, so the two were merged back into one and yours is gone.
   */
  merged?: boolean
  merged_into?: string | null
}

/**
 * Saves a template and pushes it to the people already on it.
 *
 * The mode is the whole question: changing a weightage on a template
 * twenty-three people carry changes twenty-three people's year, and
 * "template_only" is there for the case where it should not.
 */
export function usePushTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      templateId: string
      name: string
      rows: unknown[]
      reach: TemplateReach | 'template_only'
    }) => {
      /*
        One door for both cases (0138). Your own template is changed the
        way it always was; somebody else's that you can see gives you your
        own version of it, with your own people on it, and theirs is left
        exactly as it is.
      */
      const { data, error } = await supabase.rpc('edit_visible_template', {
        p_template_id: args.templateId,
        p_name: args.name,
        p_rows: args.rows,
        p_mode: args.reach,
      })
      if (error) throw new Error(friendlyError(error))
      return data as PushOutcome
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visible_templates'] })
      qc.invalidateQueries({ queryKey: ['template_items'] })
      qc.invalidateQueries({ queryKey: ['assignment'] })
      qc.invalidateQueries({ queryKey: ['team'] })
      invalidateSubmissionViews(qc)
    },
  })
}

export interface TeamMemberTemplate {
  employee_id: string
  ecode: string
  full_name: string
  designation: string | null
  template_id: string | null
  template_name: string | null
}

/**
 * Which template a person is on, by code or name — migration 0131.
 *
 * People below the caller only. Somebody in a peer's team comes back as
 * nothing at all, not as "no template": that they exist, and what their
 * KPI is, is not this manager's to know.
 */
export function useTeamMemberTemplates(query: string, fy: string) {
  const q = query.trim()
  return useQuery({
    enabled: q.length >= 2,
    queryKey: ['team_member_templates', q.toUpperCase(), fy],
    // A search box fires on every keystroke; the same answer for the same
    // letters does not need asking twice within a minute.
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('find_team_member_template', {
        p_query: q, p_fy: fy,
      })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as TeamMemberTemplate[]
    },
  })
}

/** Removes a template from the list, leaving everybody's KPI alone. */
export function useArchiveTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (templateId: string) => {
      const { data, error } = await supabase.rpc('archive_template', {
        p_template_id: templateId,
      })
      if (error) throw new Error(friendlyError(error))
      return data as { template: string; people_keeping_it: number }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['visible_templates'] }),
  })
}

/**
 * Gives a template to everybody in a list of codes.
 *
 * One round trip for the lot: the function reports per code rather than
 * failing on the first bad one, because a list of twenty pasted codes
 * with one typo in it should assign nineteen and tell you about the one.
 */
export function useApplyTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      templateId: string
      codes: string[]
      fy: string
      startsFrom?: string | null
      reach?: TemplateReach
    }) => {
      const { data, error } = await supabase.rpc('apply_template_to', {
        p_template_id: args.templateId,
        p_codes: args.codes,
        p_fy: args.fy,
        p_starts_from: args.startsFrom ?? null,
        p_mode: args.reach ?? 'forward',
      })
      if (error) throw new Error(friendlyError(error))
      return data as AssignOutcome
    },
    onSuccess: () => {
      // The counts on the templates screen, and every screen that shows
      // somebody's KPI or their team's months.
      qc.invalidateQueries({ queryKey: ['visible_templates'] })
      qc.invalidateQueries({ queryKey: ['assignment'] })
      qc.invalidateQueries({ queryKey: ['team'] })
      qc.invalidateQueries({ queryKey: ['manager_month_status'] })
      qc.invalidateQueries({ queryKey: ['pending_approvals'] })
    },
  })
}

/**
 * Which month this KPI starts from.
 *
 * An RPC rather than a column update because the rules do not match the
 * rest of the row: the KPI's contents freeze on approval, but this stays
 * settable afterwards — every KPI in the system predates the column, and
 * those answers have to be collected from people whose KPI is already
 * active. The server checks it never moves past a month already assessed.
 */
export function useSetKpiStart() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { assignmentId: string; month: string }) => {
      const { error } = await supabase.rpc('set_kpi_start', {
        p_assignment_id: args.assignmentId,
        p_starts_from: args.month,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignment'] })
      qc.invalidateQueries({ queryKey: ['approval_items'] })
      qc.invalidateQueries({ queryKey: ['pending_approvals'] })
      qc.invalidateQueries({ queryKey: ['team'] })
      qc.invalidateQueries({ queryKey: ['manager_month_status'] })
    },
  })
}

/**
 * The first month of the year already filed on this person's KPI —
 * submitted, sent back, reviewed or final. The KPI cannot start after it
 * (set_kpi_start refuses), so every start-month choice stops there rather
 * than offering a month that is then refused. A draft does not count.
 */
export function useFirstAssessedMonth(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['first_assessed_month', employeeId, fy],
    queryFn: async () => {
      const rows = await unwrap<Array<{ period_month: string }>>(
        supabase.from('kpi_submissions').select('period_month')
          .eq('employee_id', employeeId!).eq('financial_year', fy)
          .neq('status', 'draft')
          .order('period_month').limit(1),
      )
      return rows[0]?.period_month ?? null
    },
  })
}

export function useAssignmentAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      action: 'submit' | 'approve' | 'reject'
      assignmentId: string
      reason?: string
    }) => {
      const fn = {
        submit: 'submit_assignment_for_approval',
        approve: 'approve_assignment',
        reject: 'reject_assignment',
      }[args.action]

      const params: Record<string, unknown> = { p_assignment_id: args.assignmentId }
      if (args.action === 'reject') params.p_reason = args.reason ?? ''

      const { error } = await supabase.rpc(fn, params)
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignment'] })
      qc.invalidateQueries({ queryKey: ['pending_approvals'] })
      qc.invalidateQueries({ queryKey: ['pending_counts'] })
      qc.invalidateQueries({ queryKey: ['team'] })
      qc.invalidateQueries({ queryKey: ['org_kpi_status'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

// ---------------------------------------------------------------------
// Submissions — one month of assessment
// ---------------------------------------------------------------------
export function useSubmission(employeeId: string | undefined, month: string) {
  return useQuery({
    enabled: !!employeeId && !!month,
    queryKey: ['submission', employeeId, month],
    queryFn: async () => {
      const subs = await unwrap<KpiSubmission[]>(
        supabase.from('kpi_submissions').select('*')
          .eq('employee_id', employeeId!).eq('period_month', month).limit(1),
      )
      const submission = subs[0] ?? null
      if (!submission) {
        return { submission: null, items: [] as KpiSubmissionItem[], ratings: [] as CoreValueRating[], parts: [] as CorePartRating[] }
      }
      const [items, ratings, parts] = await Promise.all([
        unwrap<KpiSubmissionItem[]>(
          supabase.from('kpi_submission_items').select('*')
            .eq('submission_id', submission.id).order('sort_order'),
        ),
        unwrap<CoreValueRating[]>(
          supabase.from('core_value_ratings').select('*')
            .eq('submission_id', submission.id),
        ),
        // The parts of each core value, on a KPI that rates them in parts (0225).
        unwrap<CorePartRating[]>(
          supabase.from('core_value_part_ratings').select('*')
            .eq('submission_id', submission.id).order('sort_order'),
        ),
      ])
      return { submission, items, ratings, parts }
    },
  })
}

export function useSubmissionById(submissionId: string | undefined) {
  return useQuery({
    enabled: !!submissionId,
    queryKey: ['submission_by_id', submissionId],
    queryFn: async () => {
      const submission = await unwrap<KpiSubmission>(
        supabase.from('kpi_submissions').select('*').eq('id', submissionId!).single(),
      )
      const [items, ratings, parts, employee] = await Promise.all([
        unwrap<KpiSubmissionItem[]>(
          supabase.from('kpi_submission_items').select('*')
            .eq('submission_id', submissionId!).order('sort_order'),
        ),
        unwrap<CoreValueRating[]>(
          supabase.from('core_value_ratings').select('*').eq('submission_id', submissionId!),
        ),
        unwrap<CorePartRating[]>(
          supabase.from('core_value_part_ratings').select('*').eq('submission_id', submissionId!).order('sort_order'),
        ),
        unwrap<Employee>(
          supabase.from('employees').select('*').eq('id', submission.employee_id).single(),
        ),
      ])
      return { submission, items, ratings, parts, employee }
    },
  })
}

export function useOpenSubmission() {
  const qc = useQueryClient()
  return useMutation({
    // 0313: always the signed-in person's own month; open_submission is not callable from the browser.
    mutationFn: async (args: { month: string }) => {
      const { data, error } = await supabase.rpc('open_my_submission', {
        p_period_month: args.month,
      })
      if (error) throw new Error(friendlyError(error))
      return data as KpiSubmission
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['submission'] }),
  })
}

/**
 * KL automatic KPIs (0349, test logins only): which items of a month are automatic and their figures. The call also
 * writes the figures into the month, so the page refetches once it lands.
 */
export function useKaFill(submissionId: string | undefined) {
  return useQuery({
    queryKey: ['ka_fill', submissionId],
    enabled: !!submissionId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('ka_fill', { p_submission: submissionId })
      if (error) return { figures: {}, items: {} } as KaFill
      return { figures: data?.figures ?? {}, items: data?.items ?? {} } as KaFill
    },
  })
}
export type KaFill = { figures: Record<string, number | string | string[] | null>; items: Record<string, string> }
export const kaValue = (ka: KaFill | undefined, itemId: string) => {
  const src = ka?.items?.[itemId]
  if (!src) return undefined
  const v = ka?.figures?.[src]
  return v == null ? '' : String(v)
}

/** Saves achieved values. Scores are recomputed by the DB trigger. */
export function useSaveItemValues() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      role: 'self' | 'manager'
      updates: Array<{ id: string; achieved: number | null; remarks?: string | null }>
    }) => {
      const field = args.role === 'self' ? 'self_achieved' : 'manager_achieved'
      const remarksField = args.role === 'self' ? 'self_remarks' : 'manager_remarks'

      for (const u of args.updates) {
        const patch: Record<string, unknown> = { [field]: u.achieved }
        if (u.remarks !== undefined) patch[remarksField] = u.remarks
        const { error } = await supabase
          .from('kpi_submission_items').update(patch).eq('id', u.id)
        if (error) throw new Error(friendlyError(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['submission'] })
      qc.invalidateQueries({ queryKey: ['submission_by_id'] })
    },
  })
}

export function useSaveCoreRatings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      role: 'self' | 'manager'
      /**
       * `remarks` is why a low rating was given, and only a manager has
       * one — the column is manager_remarks and the question only
       * applies to the person doing the rating.
       */
      updates: Array<{ id: string; rating: string | null; remarks?: string | null }>
    }) => {
      const field = args.role === 'self' ? 'self_rating' : 'manager_rating'
      for (const u of args.updates) {
        const patch: Record<string, string | null> = { [field]: u.rating }
        if (args.role === 'manager' && u.remarks !== undefined) {
          patch.manager_remarks = u.remarks
        }
        // The team member's comment on their own rating (0214).
        if (args.role === 'self' && u.remarks !== undefined) patch.self_remarks = u.remarks
        const { error } = await supabase
          .from('core_value_ratings').update(patch).eq('id', u.id)
        if (error) throw new Error(friendlyError(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['submission'] })
      qc.invalidateQueries({ queryKey: ['submission_by_id'] })
    },
  })
}

/** The parts of the core values (0225): the team member's rating and learning goal, or the manager's rating. */
export function useSaveCoreParts() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      role: 'self' | 'manager'
      updates: Array<{ id: string; rating: string | null; goal?: string | null }>
    }) => {
      for (const u of args.updates) {
        const patch: Record<string, string | null> = args.role === 'self' ? { self_rating: u.rating } : { manager_rating: u.rating }
        if (args.role === 'self' && u.goal !== undefined) patch.goal = u.goal
        const { error } = await supabase.from('core_value_part_ratings').update(patch).eq('id', u.id)
        if (error) throw new Error(friendlyError(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['submission'] })
      qc.invalidateQueries({ queryKey: ['submission_by_id'] })
    },
  })
}

export function useSubmissionAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      action: 'submit_self' | 'submit_manager' | 'return' | 'finalize'
      submissionId: string
      reason?: string
    }) => {
      const fn = {
        submit_self: 'submit_self_assessment',
        submit_manager: 'submit_manager_scores',
        return: 'return_submission',
        finalize: 'finalize_submission',
      }[args.action]

      const params: Record<string, unknown> = { p_submission_id: args.submissionId }
      if (args.action === 'return') params.p_reason = args.reason ?? ''
      // Only required when the manager is scoring materially below the
      // self assessment — the server decides that, and refuses if it is
      // needed and missing.
      if (args.action === 'submit_manager') params.p_reason = args.reason ?? null

      const { error } = await supabase.rpc(fn, params)
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => invalidateSubmissionViews(qc),
  })
}

// ---------------------------------------------------------------------
// Team / manager views
// ---------------------------------------------------------------------
export function useMyTeam(managerId: string | undefined) {
  return useQuery({
    enabled: !!managerId,
    queryKey: ['team', managerId],
    queryFn: () =>
      unwrap<Employee[]>(
        supabase.from('employees').select('*')
          .eq('reporting_manager_id', managerId!).eq('is_active', true)
          .order('full_name'),
      ),
  })
}

/** Everything a manager needs for the team grid, in two round trips. */
export function useTeamMonth(managerId: string | undefined, month: string, fy: string) {
  return useQuery({
    enabled: !!managerId,
    queryKey: ['team', 'month', managerId, month, fy],
    queryFn: async () => {
      const team = await unwrap<Employee[]>(
        supabase.from('employees').select('*')
          .eq('reporting_manager_id', managerId!).eq('is_active', true)
          .order('full_name'),
      )
      if (team.length === 0) return { team, submissions: [], assignments: [] }

      const ids = team.map(t => t.id)
      const [submissions, assignments] = await Promise.all([
        unwrap<KpiSubmission[]>(
          supabase.from('kpi_submissions').select('*')
            .in('employee_id', ids).eq('period_month', month),
        ),
        unwrap<KpiAssignment[]>(
          supabase.from('kpi_assignments').select('*')
            .in('employee_id', ids).eq('financial_year', fy)
            .in('status', ['draft', 'pending_approval', 'active', 'rejected']),
        ),
      ])
      return { team, submissions, assignments }
    },
  })
}

export function usePendingApprovals(managerId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!managerId,
    queryKey: ['pending_approvals', managerId, fy],
    queryFn: async () => {
      const team = await unwrap<Employee[]>(
        supabase.from('employees').select('*')
          .eq('reporting_manager_id', managerId!).eq('is_active', true),
      )
      if (team.length === 0) return []
      const assignments = await unwrap<KpiAssignment[]>(
        supabase.from('kpi_assignments').select('*')
          .in('employee_id', team.map(t => t.id))
          .eq('financial_year', fy).eq('status', 'pending_approval'),
      )
      const byId = new Map(team.map(t => [t.id, t]))
      return assignments.map(a => ({ assignment: a, employee: byId.get(a.employee_id)! }))
    },
  })
}

// ---------------------------------------------------------------------
// History / annual
// ---------------------------------------------------------------------
export function useSubmissionHistory(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['history', employeeId, fy],
    queryFn: () =>
      unwrap<KpiSubmission[]>(
        supabase.from('kpi_submissions').select('*')
          .eq('employee_id', employeeId!).eq('financial_year', fy)
          .order('period_month'),
      ),
  })
}

/**
 * Counts for the nav badges: KPIs awaiting approval and months awaiting
 * scoring. One round trip each, head-only, so it is cheap to poll.
 */
export function usePendingCounts(managerId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!managerId,
    queryKey: ['pending_counts', managerId, fy],
    refetchInterval: 60_000,
    queryFn: async () => {
      const team = await unwrap<Array<{ id: string }>>(
        supabase.from('employees').select('id')
          .eq('reporting_manager_id', managerId!).eq('is_active', true),
      )
      if (team.length === 0) return { approvals: 0, scoring: 0 }
      const ids = team.map(t => t.id)

      const [{ count: approvals }, { count: scoring }] = await Promise.all([
        supabase.from('kpi_assignments')
          .select('id', { count: 'exact', head: true })
          .in('employee_id', ids).eq('financial_year', fy).eq('status', 'pending_approval'),
        // Scoped to the year, like the approvals count beside it. Without
        // it this counted months submitted in previous financial years,
        // so the My Team badge could read 1 while every tile on the team
        // screen read 0 — and nothing on the screen said where the one
        // was. Across all MONTHS of the year is deliberate and is the
        // other half of that mismatch: a June submission still waiting
        // is real work, and the team screen only ever shows the month in
        // its dropdown.
        supabase.from('kpi_submissions')
          .select('id', { count: 'exact', head: true })
          .in('employee_id', ids).eq('financial_year', fy).eq('status', 'submitted'),
      ])
      return { approvals: approvals ?? 0, scoring: scoring ?? 0 }
    },
  })
}

// ---------------------------------------------------------------------
// Approvals: everything waiting for a manager, in one place
// ---------------------------------------------------------------------

/** What a manager is being waited on for. */
export type InboxKind = 'score' | 'kpi' | 'request' | 'question'

export interface InboxItem {
  id: string
  /** The month it is about, when it is about one. */
  month: string | null
  /** When it started waiting for this manager. */
  since: string
  /** For a request: what is asked. */
  what?: 'deletion' | 'reopen' | 'revision'
}

export interface InboxRow {
  person: { id: string; full_name: string; ecode: string; designation: string | null }
  kind: InboxKind
  /** Oldest first. */
  items: InboxItem[]
}

export interface ManagerInbox {
  rows: InboxRow[]
  /** Months to score, KPIs to approve, requests, questions. */
  counts: Record<InboxKind, number>
  total: number
}

/**
 * One list of everything waiting for this manager, one row a person and
 * kind (Joy sir, 14 Dec: tabs appeared and vanished as work arrived, and
 * the months to score were only on My team). The Approvals tab is always
 * there and carries the total; each row is one press to the thing to do.
 *
 * The same scope as the counts it replaces: direct reports, this year's
 * months and KPIs, requests at the manager's stage, open questions.
 */
export function useManagerInbox(managerId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!managerId,
    queryKey: ['manager_inbox', managerId, fy],
    refetchInterval: 60_000,
    queryFn: async (): Promise<ManagerInbox> => {
      const counts: Record<InboxKind, number> = { score: 0, kpi: 0, request: 0, question: 0 }
      const team = await unwrap<InboxRow['person'][]>(
        supabase.from('employees').select('id, full_name, ecode, designation')
          .eq('reporting_manager_id', managerId!).eq('is_active', true),
      )
      if (team.length === 0) return { rows: [], counts, total: 0 }
      const ids = team.map(t => t.id)

      // A director's backlog can pass the 1,000-row page, so this one is paged.
      const waitingMonths = async () => {
        const all: Array<{ id: string; employee_id: string; period_month: string; self_submitted_at: string | null; updated_at: string }> = []
        for (let from = 0; ; from += 1000) {
          const page = await unwrap<typeof all>(
            supabase.from('kpi_submissions')
              .select('id, employee_id, period_month, self_submitted_at, updated_at')
              .in('employee_id', ids).eq('financial_year', fy).eq('status', 'submitted')
              .order('id').range(from, from + 999),
          )
          all.push(...page)
          if (page.length < 1000) return all
        }
      }

      const [subs, kpis, records, revisions, questions] = await Promise.all([
        waitingMonths(),
        unwrap<Array<{ id: string; employee_id: string; submitted_at: string | null; updated_at: string }>>(
          supabase.from('kpi_assignments').select('id, employee_id, submitted_at, updated_at')
            .in('employee_id', ids).eq('financial_year', fy).eq('status', 'pending_approval'),
        ),
        unwrap<Array<{ id: string; employee_id: string; period_month: string | null; kind: string | null; created_at: string }>>(
          supabase.from('record_deletion_requests').select('id, employee_id, period_month, kind, created_at')
            .in('employee_id', ids).eq('status', 'pending_manager'),
        ),
        unwrap<Array<{ id: string; employee_id: string; created_at: string }>>(
          supabase.from('kpi_revision_requests').select('id, employee_id, created_at')
            .in('employee_id', ids).eq('status', 'pending_manager'),
        ),
        unwrap<Array<{ id: string; employee_id: string; submission_id: string; raised_at: string }>>(
          supabase.from('kpi_score_queries').select('id, employee_id, submission_id, raised_at')
            .in('employee_id', ids).eq('status', 'open'),
        ),
      ])

      // The month a question is about lives on its submission.
      const questionMonth = new Map<string, string>()
      if (questions.length) {
        const rows = await unwrap<Array<{ id: string; period_month: string }>>(
          supabase.from('kpi_submissions').select('id, period_month')
            .in('id', [...new Set(questions.map(q => q.submission_id))]),
        )
        for (const r of rows) questionMonth.set(r.id, r.period_month)
      }

      const byKey = new Map<string, InboxRow>()
      const people = new Map(team.map(p => [p.id, p]))
      const add = (employeeId: string, kind: InboxKind, item: InboxItem) => {
        const person = people.get(employeeId)
        if (!person) return
        const key = `${employeeId}:${kind}`
        const row = byKey.get(key) ?? { person, kind, items: [] }
        row.items.push(item)
        byKey.set(key, row)
        counts[kind] += 1
      }
      for (const s of subs) add(s.employee_id, 'score', { id: s.id, month: s.period_month, since: s.self_submitted_at ?? s.updated_at })
      for (const a of kpis) add(a.employee_id, 'kpi', { id: a.id, month: null, since: a.submitted_at ?? a.updated_at })
      for (const r of records) {
        add(r.employee_id, 'request', {
          id: r.id, month: r.period_month, since: r.created_at, what: r.kind === 'reopen' ? 'reopen' : 'deletion',
        })
      }
      for (const r of revisions) add(r.employee_id, 'request', { id: r.id, month: null, since: r.created_at, what: 'revision' })
      for (const q of questions) {
        add(q.employee_id, 'question', { id: q.id, month: questionMonth.get(q.submission_id) ?? null, since: q.raised_at })
      }

      // Months in order inside a row, so Score opens the oldest; rows by who has waited longest.
      const rows = [...byKey.values()]
      for (const r of rows) {
        r.items.sort((a, b) => (a.month ?? '').localeCompare(b.month ?? '') || a.since.localeCompare(b.since))
      }
      const oldest = (r: InboxRow) => r.items.reduce((m, i) => (i.since < m ? i.since : m), r.items[0].since)
      rows.sort((a, b) => oldest(a).localeCompare(oldest(b)))
      return { rows, counts, total: counts.score + counts.kpi + counts.request + counts.question }
    },
  })
}

// ---------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------

/** Per-KRA attainment for a set of people, used for weak-area analysis. */
export function useKraAttainment(employeeIds: string[] | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeIds?.length,
    queryKey: ['kra_attainment', employeeIds, fy],
    queryFn: () =>
      unwrap<KraAttainmentRow[]>(
        supabase.from('v_kra_attainment').select('*')
          .in('employee_id', employeeIds!).eq('financial_year', fy)
          .order('period_month'),
      ),
  })
}

/**
 * Where you stand on each KRA against people doing the same job.
 *
 * Server-side because it has to be: a team member can read their own
 * scores and nobody else's, so no query this client could make would
 * produce a peer average. The RPC returns an average and a count.
 */
export function useKraBenchmark(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['kra_benchmark', employeeId, fy],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_kra_benchmark', {
        p_employee_id: employeeId,
        p_financial_year: fy,
      })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as KraBenchmarkRow[]
    },
  })
}

export function useWeakAreas(employeeIds: string[] | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeIds?.length,
    queryKey: ['weak_areas', employeeIds, fy],
    queryFn: () =>
      unwrap<WeakAreaRow[]>(
        supabase.from('v_employee_weak_areas').select('*')
          .in('employee_id', employeeIds!).eq('financial_year', fy),
      ),
  })
}

/**
 * Which bands each person carries this year.
 *
 * Read off the KPI rather than inferred from the scores, so a column for
 * ESMS appears because somebody is measured on it, not because somebody
 * has finally been scored on it.
 */
export function useTeamAssignments(employeeIds: string[] | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeIds?.length,
    queryKey: ['team_assignments', employeeIds, fy],
    queryFn: async () => {
      const assignments = await unwrap<KpiAssignment[]>(
        supabase.from('kpi_assignments').select('*')
          .in('employee_id', employeeIds!).eq('financial_year', fy)
          .in('status', ['draft', 'pending_approval', 'active', 'rejected']),
      )
      if (assignments.length === 0) {
        return { assignments, items: [] as KpiAssignmentItem[] }
      }
      // The rows themselves, because "who has the same KPI" has to be
      // answered from the KPI. Answering it from the scores puts two
      // people with identical KPIs in different groups the moment one of
      // them has been scored on fewer rows than the other.
      const items = await unwrap<KpiAssignmentItem[]>(
        supabase.from('kpi_assignment_items').select('*')
          .in('assignment_id', assignments.map(a => a.id)),
      )
      return { assignments, items }
    },
  })
}

/** Every month for a set of people — the basis for exports and trends. */
export function useTeamSubmissions(employeeIds: string[] | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeIds?.length,
    queryKey: ['team_submissions', employeeIds, fy],
    // In pages, 200 people at a time: a large team's year passes the API's 1,000-row cap (15 Oct).
    queryFn: async () => {
      const out: KpiSubmission[] = []
      for (let i = 0; i < employeeIds!.length; i += 200) {
        for (let from = 0; ; from += 1000) {
          const rows = await unwrap<KpiSubmission[]>(
            supabase.from('kpi_submissions').select('*')
              .in('employee_id', employeeIds!.slice(i, i + 200)).eq('financial_year', fy)
              .order('period_month').order('id').range(from, from + 999),
          )
          out.push(...rows)
          if (rows.length < 1000) break
        }
      }
      return out.sort((a, b) => a.period_month.localeCompare(b.period_month))
    },
  })
}

// ---------------------------------------------------------------------
// HR admin
// ---------------------------------------------------------------------
/** HR reports count employees only: test and admin logins are left out (0203; the user, 15 Oct). */
async function onlyEmployees<T extends { employee_id: string }>(rows: T[]): Promise<T[]> {
  const { data } = await supabase.rpc('non_employee_ids')
  const not = (data ?? {}) as Record<string, string>
  return rows.filter(r => !not[r.employee_id])
}

export function useOrgKpiStatus(enabled: boolean, fy: string) {
  return useQuery({
    enabled,
    queryKey: ['org_kpi_status', fy],
    queryFn: async () => {
      // 1,100+ active employees, so page through rather than truncate at
      // PostgREST's default limit and quietly under-report.
      //
      // The .order() is what makes paging safe. Each request is a separate
      // query, and without an ORDER BY the planner is free to return rows
      // in a different order each time — so a row could land in both pages
      // or in neither. That is exactly what happened: one employee
      // appeared twice in the list and the approved-KPI count read 4 when
      // three exist.
      const all: OrgKpiStatusRow[] = []
      for (let from = 0; ; from += 1000) {
        const page = await unwrap<OrgKpiStatusRow[]>(
          supabase.from('v_org_kpi_status').select('*')
            .order('ecode').range(from, from + 999),
        )
        all.push(...page)
        if (page.length < 1000) break
      }
      return onlyEmployees(all)
    },
  })
}

/**
 * The same rows for everybody, active or not, for HR Employees' "Include
 * inactive" option.
 *
 * A separate view rather than the filter lifted off v_org_kpi_status: the
 * Overview and Reports pages count active people from that one, and so does
 * v_manager_completion. Under the same query-key prefix, so everything that
 * invalidates ['org_kpi_status'] after an edit -- switching somebody back to
 * Active included -- refreshes this list too.
 */
export function useOrgKpiStatusAll(enabled: boolean, fy: string) {
  return useQuery({
    enabled,
    queryKey: ['org_kpi_status', 'all', fy],
    queryFn: async () => {
      // Paged and ordered for the same reason as the active list above.
      const all: OrgKpiStatusAllRow[] = []
      for (let from = 0; ; from += 1000) {
        const page = await unwrap<OrgKpiStatusAllRow[]>(
          supabase.from('v_org_kpi_status_all').select('*')
            .order('ecode').range(from, from + 999),
        )
        all.push(...page)
        if (page.length < 1000) break
      }
      return onlyEmployees(all)
    },
  })
}

// ---------------------------------------------------------------------
// The HR report
// ---------------------------------------------------------------------

/** Dimensions to slice by. Order matters — it is the column order too. */
export type ReportDim = 'function' | 'department' | 'manager'

/**
 * The one report behind what used to be three tabs.
 *
 * Aggregation happens in SQL, so changing the grouping returns tens of
 * rows rather than re-summing thousands in the browser, and the export
 * is the same rows the table is showing.
 */
export function useKpiReport(
  fy: string,
  opts: {
    month?: string | null
    fn?: string | null
    department?: string | null
    managerId?: string | null
    groupBy: ReportDim[]
    enabled?: boolean
  },
) {
  const { month, fn, department, managerId, groupBy, enabled = true } = opts
  return useQuery({
    enabled: enabled && groupBy.length > 0,
    queryKey: ['kpi_report', fy, month ?? 'ytd', fn, department, managerId, groupBy],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('kpi_report', {
        p_financial_year: fy,
        p_month: month ?? null,
        p_function: fn ?? null,
        p_department: department ?? null,
        p_manager_id: managerId ?? null,
        p_group_by: groupBy,
      })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as KpiReportRow[]
    },
  })
}

/**
 * Every function / department / manager combination that exists, for the
 * cascading filters.
 *
 * Pulled from one month of the report rows: the view crosses employees
 * with months, so a single month is exactly one row per person — the
 * cheapest way to get all three dimensions already scoped by RLS.
 */
export function useReportFilterTree(fy: string, anyMonth: string, enabled: boolean) {
  return useQuery({
    enabled,
    staleTime: 5 * 60_000,
    queryKey: ['report_filter_tree', fy, anyMonth],
    queryFn: async () => {
      const rows: Array<{
        function_name: string; department: string
        manager_id: string; manager_ecode: string; manager_name: string
      }> = []
      for (let from = 0; ; from += 1000) {
        const page = await unwrap<typeof rows>(
          supabase.from('v_kpi_report_rows')
            .select('function_name, department, manager_id, manager_ecode, manager_name')
            .eq('financial_year', fy).eq('period_month', anyMonth)
            .order('function_name').range(from, from + 999),
        )
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows
    },
  })
}

/**
 * Month-by-month status per manager.
 *
 * One hook, two readings, because it is the same shape either way: HR
 * pins a month and reads every manager; a manager pins themselves and
 * reads every month. The view is security_invoker, so the scoping is the
 * database's job — a manager gets their own row whatever they ask for.
 */
export function useManagerMonthStatus(
  fy: string,
  opts: { month?: string; managerId?: string; enabled?: boolean } = {},
) {
  const { month, managerId, enabled = true } = opts
  return useQuery({
    enabled,
    queryKey: ['manager_month_status', fy, month ?? 'all', managerId ?? 'all'],
    queryFn: () => {
      let q = supabase.from('v_manager_month_status').select('*')
        .eq('financial_year', fy)
      if (month) q = q.eq('period_month', month)
      if (managerId) q = q.eq('manager_id', managerId)
      return unwrap<ManagerMonthStatusRow[]>(
        q.order('period_month').order('manager_name'),
      )
    },
  })
}

export function useManagerCompletion(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['manager_completion'],
    queryFn: () =>
      unwrap<ManagerCompletionRow[]>(
        supabase.from('v_manager_completion').select('*')
          .order('team_size', { ascending: false }),
      ),
  })
}

export function useManagerTat(enabled: boolean, fy: string) {
  return useQuery({
    enabled,
    queryKey: ['manager_tat', fy],
    queryFn: () =>
      unwrap<ManagerTatRow[]>(
        supabase.from('v_manager_tat').select('*').eq('financial_year', fy),
      ),
  })
}

// ---------------------------------------------------------------------
// Closing the month
// ---------------------------------------------------------------------

/**
 * Closes any month whose date has come.
 *
 * There is no scheduler here, so months settle when somebody reads a
 * screen that lists them — which is the moment it matters, and an unread
 * month that has not settled is one nobody is editing either. Global
 * rather than scoped to the caller: the rule is a date, identical for
 * everyone, and settling only what the reader can see would make "is it
 * final yet" depend on who last opened the app.
 */
export function useSettleDueMonths(enabled: boolean) {
  const qc = useQueryClient()
  return useQuery({
    enabled,
    queryKey: ['settle_due'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('settle_due_submissions')
      if (error) return 0
      const n = (data as number) ?? 0
      if (n > 0) invalidateSubmissionViews(qc)
      return n
    },
  })
}

/** The company-wide closing day — a day of the following month. */
export function useMonthClose() {
  return useQuery({
    queryKey: ['month_close'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await unwrap<Array<{ value: { closing_day?: number | null } }>>(
        supabase.from('app_settings').select('value').eq('key', 'month_close').limit(1),
      )
      // Null is a real answer here — SW Admin turning closing off —
      // so it is not coalesced to a default. Only a missing row is.
      return rows.length ? rows[0].value.closing_day ?? null : 10
    },
  })
}

export function useSetMonthClose() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (day: number | null) => {
      const { error } = await supabase.rpc('set_month_close', { p_closing_day: day })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['month_close'] })
      qc.invalidateQueries({ queryKey: ['score_query_state'] })
      qc.invalidateQueries({ queryKey: ['settle_due'] })
    },
  })
}

// ---------------------------------------------------------------------
// Profile photos
// ---------------------------------------------------------------------

/**
 * Both writes go through a definer function rather than an RLS policy on
 * employees: that table holds reporting lines and job roles, and opening
 * it to self-update so one column can be written is how somebody ends up
 * able to change who they report to.
 */
export function useSetMyAvatar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (dataUrl: string | null) => {
      const { error } = await supabase.rpc('set_my_avatar', { p_data: dataUrl })
      if (error) throw new Error(friendlyError(error))
    },
    // Every list that draws a face reads the employee row, so they all
    // go — the header, the team grid, the analysis table.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['team'] })
      qc.invalidateQueries({ queryKey: ['manager'] })
      qc.invalidateQueries({ queryKey: ['me'] })
    },
  })
}

/**
 * HR Admin / SW Admin setting their own official address.
 *
 * Only those two, and only their own row — the server decides both, see
 * migration 0105. It is here rather than in the HR screens because these
 * are shared logins with no person behind them for HR to maintain, and
 * the address is what turns on the emailed code when either of them
 * changes a password.
 */
/**
 * Saves the signed-in person's official number (0141).
 *
 * Their own row only — the function has no argument for whose. Revive Lab's
 * route card starts its contact number from this, so an engineer sending a
 * spare in never types it twice.
 */
export function useSetMyOfficialPhone() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (phone: string) => {
      const { data, error } = await supabase.rpc('set_my_official_phone', { p_phone: phone })
      if (error) throw new Error(friendlyError(error))
      return data as string | null
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['me'] })
      qc.invalidateQueries({ queryKey: ['employees'] })
    },
  })
}

export function useSetMyWorkEmail() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (email: string) => {
      const { error } = await supabase.rpc('set_my_work_email', { p_email: email })
      if (error) throw new Error(friendlyError(error))
    },
    // ChangePassword reads work_email off the same employee row to decide
    // whether to ask for a code, so it has to see this straight away.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['me'] })
      qc.invalidateQueries({ queryKey: ['employees'] })
    },
  })
}

export function useRemoveAvatar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { employeeId: string; reason: string }) => {
      const { error } = await supabase.rpc('remove_avatar', {
        p_employee_id: args.employeeId,
        p_reason: args.reason,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['team'] }),
  })
}

// ---------------------------------------------------------------------
// Score queries — a team member questioning how a month was scored
// ---------------------------------------------------------------------

export const EVIDENCE_BUCKET = 'kpi-evidence'

/** Whether the button should be offered, straight from the rule. */
export function useScoreQueryState(submissionId: string | undefined) {
  return useQuery({
    enabled: !!submissionId,
    queryKey: ['score_query_state', submissionId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('score_query_state', {
        p_submission_id: submissionId,
      })
      if (error) throw new Error(friendlyError(error))
      return ((data ?? [])[0] ?? null) as ScoreQueryState | null
    },
  })
}

export interface QueryPointInput {
  item_id: string
  kind: ScoreQueryKind
  note?: string | null
  /** Named parts of the row — the individual core values. */
  sub_items?: string[]
  /** A file the team member picked, uploaded before the query is written. */
  file?: File | null
}

/**
 * Raises the query, evidence first.
 *
 * The files go up before the row exists, because a query that references
 * an upload which then failed is worse than an upload with no query —
 * the second is a stray object the purge will never find, and the first
 * is a broken link in an argument about somebody's appraisal. Anything
 * already uploaded is removed if a later one fails.
 */
export function useRaiseScoreQuery() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      submissionId: string
      note?: string | null
      points: QueryPointInput[]
    }) => {
      const uploaded: string[] = []
      try {
        const payload = []
        for (const p of args.points) {
          let path: string | null = null
          if (p.file) {
            // Scoped by submission: the storage policy reads the first
            // folder segment to decide whose month this is.
            const safe = p.file.name.replace(/[^\w.\- ]+/g, '_').slice(-80)
            path = `${args.submissionId}/${p.item_id}/${Date.now()}-${safe}`
            const { error } = await supabase.storage
              .from(EVIDENCE_BUCKET).upload(path, p.file, { upsert: false })
            if (error) throw new Error(friendlyError(error))
            uploaded.push(path)
          }
          payload.push({
            item_id: p.item_id,
            kind: p.kind,
            note: p.note ?? null,
            sub_items: p.sub_items ?? [],
            evidence_path: path,
            evidence_name: p.file?.name ?? null,
          })
        }

        const { error } = await supabase.rpc('raise_score_query', {
          p_submission_id: args.submissionId,
          p_note: args.note ?? null,
          p_points: payload,
        })
        if (error) throw new Error(friendlyError(error))
      } catch (err) {
        if (uploaded.length) {
          await supabase.storage.from(EVIDENCE_BUCKET).remove(uploaded)
        }
        throw err
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['score_query_state'] })
      qc.invalidateQueries({ queryKey: ['score_queries'] })
      qc.invalidateQueries({ queryKey: ['open_query_months'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

export interface ScoreQueryRow {
  query: ScoreQuery
  points: ScoreQueryPoint[]
  employee: Employee | undefined
  submission: KpiSubmission | undefined
  items: KpiSubmissionItem[]
}

/**
 * Every query the signed-in person is allowed to see, newest first.
 *
 * One hook for both readings — a manager gets their team's, HR gets the
 * lot — because RLS decides that, not the caller. HR's screen is
 * read-only by role, not by asking a different question.
 */
export function useScoreQueries(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['score_queries'],
    refetchInterval: 60_000,
    queryFn: async (): Promise<ScoreQueryRow[]> => {
      const queries = await unwrap<ScoreQuery[]>(
        supabase.from('kpi_score_queries').select('*')
          .order('raised_at', { ascending: false }),
      )
      if (queries.length === 0) return []

      const ids = queries.map(q => q.id)
      const subIds = [...new Set(queries.map(q => q.submission_id))]
      const empIds = [...new Set(queries.map(q => q.employee_id))]

      const [points, people, submissions, items] = await Promise.all([
        unwrap<ScoreQueryPoint[]>(
          supabase.from('kpi_score_query_points').select('*').in('query_id', ids),
        ),
        unwrap<Employee[]>(
          supabase.from('employees').select('*').in('id', empIds),
        ),
        unwrap<KpiSubmission[]>(
          supabase.from('kpi_submissions').select('*').in('id', subIds),
        ),
        unwrap<KpiSubmissionItem[]>(
          supabase.from('kpi_submission_items').select('*')
            .in('submission_id', subIds).order('sort_order'),
        ),
      ])

      const byPerson = new Map(people.map(p => [p.id, p]))
      const bySub = new Map(submissions.map(s => [s.id, s]))
      return queries.map(query => ({
        query,
        points: points.filter(p => p.query_id === query.id),
        employee: byPerson.get(query.employee_id),
        submission: bySub.get(query.submission_id),
        items: items.filter(i => i.submission_id === query.submission_id),
      }))
    },
  })
}

/**
 * The nav badge. Counted in SQL, and scoped by RLS rather than by this
 * query — a manager's own policy is what limits it to their team.
 */
export function useOpenScoreQueries(enabled: boolean, employeeId?: string) {
  return useQuery({
    enabled,
    queryKey: ['open_score_queries', employeeId ?? null],
    refetchInterval: 60_000,
    queryFn: async () => {
      let q = supabase
        .from('kpi_score_queries')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open')
      // Their own question, which they can read and cannot answer, was
      // counted here and on the tab — a manager who queried their own
      // score carried a badge that nothing they could do would clear.
      if (employeeId) q = q.neq('employee_id', employeeId)
      const { count, error } = await q
      if (error) throw new Error(friendlyError(error))
      return count ?? 0
    },
  })
}

/**
 * The months that have a question hanging over them.
 *
 * Just the ids, so every list that draws a status badge can say "Under
 * review" without fetching the queries themselves. Scoped by RLS: a team
 * member gets their own, a manager gets their team's.
 */
export function useOpenQueryMonths(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['open_query_months'],
    refetchInterval: 60_000,
    queryFn: async () => {
      const rows = await unwrap<Array<{ submission_id: string }>>(
        supabase.from('kpi_score_queries').select('submission_id').eq('status', 'open'),
      )
      return new Set(rows.map(r => r.submission_id))
    },
  })
}

export function useAnswerScoreQuery() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { queryId: string; response: string }) => {
      const { error } = await supabase.rpc('answer_score_query', {
        p_query_id: args.queryId,
        p_response: args.response,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['score_queries'] })
      qc.invalidateQueries({ queryKey: ['score_query_state'] })
      qc.invalidateQueries({ queryKey: ['open_query_months'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      invalidateSubmissionViews(qc)
    },
  })
}

/** A short-lived link to one attachment. Private bucket, so never a URL. */
export async function evidenceUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(EVIDENCE_BUCKET).createSignedUrl(path, 120)
  if (error) throw new Error(friendlyError(error))
  return data.signedUrl
}

/**
 * Deletes evidence whose window has closed on a query already answered.
 *
 * Two steps on purpose: removing the row from storage.objects would
 * leave the file itself behind, so the Storage API does the deleting and
 * the database is only told afterwards. Run when a manager or HR opens
 * the queries screen — there is no scheduler in this system, and tying
 * it to the screen that lists them means it runs about as often as
 * anybody looks.
 */
export async function purgeExpiredEvidence(): Promise<number> {
  const { data, error } = await supabase.rpc('expired_query_evidence')
  if (error) return 0
  const rows = (data ?? []) as Array<{ query_id: string; path: string }>
  if (rows.length === 0) return 0

  const { error: rmError } = await supabase.storage
    .from(EVIDENCE_BUCKET).remove(rows.map(r => r.path))
  if (rmError) return 0

  await supabase.rpc('mark_query_evidence_purged', {
    p_query_ids: [...new Set(rows.map(r => r.query_id))],
  })
  return rows.length
}

// ---------------------------------------------------------------------
// Turnaround policy
// ---------------------------------------------------------------------

export interface TatPolicy {
  /** Days a team member gets after the month ends before it counts. */
  tm_grace_days: number
  /** Days a manager gets, from the same month boundary. */
  manager_grace_days: number
  /** First month turnaround is measured at all. Null = every month. */
  starts_from: string | null
  /** First month the last days apply to (0153). Null = none. */
  deadlines_from?: string | null
  /** Employee ids with no last days (0293): none on their own months, none to score as the manager. */
  exempt?: string[]
  /** Set by forPeople() for one month's team member and manager: that side has no last day. */
  no_tm?: boolean
  no_mgr?: boolean
}

/** The policy as it applies to one month's team member and manager (0293). */
export function forPeople(p: TatPolicy | undefined, employeeId?: string | null, managerId?: string | null): TatPolicy | undefined {
  if (!p?.exempt?.length) return p
  const own = !!employeeId && p.exempt.includes(employeeId)
  const boss = !!managerId && p.exempt.includes(managerId)
  return { ...p, no_tm: own, no_mgr: own || boss }
}

export const TAT_POLICY_FALLBACK: TatPolicy = {
  tm_grace_days: 3, manager_grace_days: 5, starts_from: null,
}

/**
 * Readable by everyone — it is the allowance they are being held to, and
 * a deadline nobody can look up is not a deadline. Writing it goes
 * through an RPC, because app_settings is HR's by RLS and this is SW
 * Admin's to set.
 */
export function useTatPolicy() {
  return useQuery({
    queryKey: ['tat_policy'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await unwrap<Array<{ value: TatPolicy }>>(
        supabase.from('app_settings').select('value').eq('key', 'tat_policy').limit(1),
      )
      return { ...TAT_POLICY_FALLBACK, ...(rows[0]?.value ?? {}) } as TatPolicy
    },
  })
}

export function useSaveTatPolicy() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: TatPolicy) => {
      const { error } = await supabase.rpc('set_tat_policy', {
        p_tm_grace: p.tm_grace_days,
        p_manager_grace: p.manager_grace_days,
        p_starts_from: p.starts_from,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tat_policy'] })
      // Every turnaround figure on every screen is measured against it,
      // and moving a last day opens or settles months (0153).
      qc.invalidateQueries()
    },
  })
}

// ---------------------------------------------------------------------
// Removal requests
// ---------------------------------------------------------------------
export function useRemovalRequests(status?: 'pending') {
  return useQuery({
    queryKey: ['removal_requests', status],
    queryFn: async () => {
      let q = supabase.from('tm_removal_requests').select('*')
        .order('created_at', { ascending: false })
      if (status) q = q.eq('status', status)
      const rows = await unwrap<TmRemovalRequest[]>(q)
      if (rows.length === 0) return []

      const ids = [...new Set(rows.flatMap(r => [r.employee_id, r.requested_by]))]
      const people = await unwrap<Employee[]>(
        supabase.from('employees').select('*').in('id', ids),
      )
      const byId = new Map(people.map(p => [p.id, p]))
      return rows.map(r => ({
        request: r,
        employee: byId.get(r.employee_id),
        requester: byId.get(r.requested_by),
      }))
    },
  })
}

export function useRemovalAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      action: 'request' | 'review'
      employeeId?: string
      reason?: string
      lastWorkingDay?: string | null
      requestId?: string
      approve?: boolean
      note?: string
    }) => {
      if (args.action === 'request') {
        const { data, error } = await supabase.rpc('request_tm_removal', {
          p_employee_id: args.employeeId,
          p_reason: args.reason ?? '',
          p_last_working_day: args.lastWorkingDay ?? null,
        })
        if (error) throw new Error(friendlyError(error))
        // Somebody has left and is still on the payroll screen until HR
        // acts. Over a weekend that is days, for want of one email.
        notifyHr('leaver', (data as { id?: string } | null)?.id)
      } else {
        const { error } = await supabase.rpc('review_tm_removal', {
          p_request_id: args.requestId,
          p_approve: args.approve ?? false,
          p_note: args.note ?? null,
        })
        if (error) throw new Error(friendlyError(error))
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['removal_requests'] })
      qc.invalidateQueries({ queryKey: ['team'] })
      qc.invalidateQueries({ queryKey: ['org_kpi_status'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
    },
  })
}

// ---------------------------------------------------------------------
// Record requests — deleting a wrongly submitted month, and revising a
// KPI that has already been approved and locked. Different subjects, the
// same two-stage governance, so they share a screen and a badge.
// ---------------------------------------------------------------------

/** Both queues, with the people attached, newest first. */
export function useRecordRequests() {
  return useQuery({
    queryKey: ['record_requests'],
    queryFn: async () => {
      const [deletions, revisions] = await Promise.all([
        unwrap<Array<DeletionRequest & { kind?: string }>>(
          supabase.from('record_deletion_requests').select('*')
            .order('created_at', { ascending: false }),
        ),
        unwrap<RevisionRequest[]>(
          supabase.from('kpi_revision_requests').select('*')
            .order('created_at', { ascending: false }),
        ),
      ])

      const rows: RecordRequest[] = [
        // One table holds both: a month to remove, and a month a last day closed to open again (0273).
        ...deletions.map(r => r.kind === 'reopen'
          ? { ...r, kind: 'reopen' as const }
          : { ...r, kind: 'deletion' as const }),
        ...revisions.map(r => ({ kind: 'revision' as const, ...r })),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at))

      if (rows.length === 0) return []

      const ids = [...new Set(rows.flatMap(r => [r.employee_id, r.requested_by]))]
      const people = await unwrap<Employee[]>(
        supabase.from('employees').select('*').in('id', ids),
      )
      const byId = new Map(people.map(p => [p.id, p]))
      return rows.map(request => ({
        request,
        employee: byId.get(request.employee_id),
        requester: byId.get(request.requested_by),
      }))
    },
  })
}

/**
 * The nav badge. Counted in SQL rather than by filtering the list above,
 * so the number is the same one the server would enforce — a client-side
 * filter over rows RLS happened to return is a different question.
 */
export function usePendingRecordRequests(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['pending_record_requests'],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_pending_record_requests')
      if (error) throw new Error(friendlyError(error))
      return (data as number) ?? 0
    },
  })
}

/**
 * The request to open this month (0273), whatever became of it: a month is
 * asked about once, so a decided one still takes the button's place.
 */
export function useReopenRequest(submissionId: string | undefined) {
  return useQuery({
    enabled: !!submissionId,
    queryKey: ['open_request', 'reopen', submissionId],
    queryFn: async () => {
      const rows = await unwrap<Array<{ status: string }>>(
        supabase.from('record_deletion_requests').select('status')
          .eq('submission_id', submissionId!).eq('kind', 'reopen').limit(1),
      )
      return rows[0] ?? null
    },
  })
}

/** Is there already an open request against this month or this KPI? */
export function useOpenRequestFor(
  kind: 'deletion' | 'revision',
  id: string | undefined,
) {
  return useQuery({
    enabled: !!id,
    queryKey: ['open_request', kind, id],
    queryFn: async () => {
      const table = kind === 'deletion'
        ? 'record_deletion_requests' : 'kpi_revision_requests'
      const column = kind === 'deletion' ? 'submission_id' : 'assignment_id'
      const rows = await unwrap<Array<{ status: string }>>(
        supabase.from(table).select('status')
          .eq(column, id!).in('status', ['pending_manager', 'pending_hr']).limit(1),
      )
      return rows[0] ?? null
    },
  })
}

export function useRequestAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: {
      kind: 'deletion' | 'reopen' | 'revision'
      action: 'request' | 'review'
      /** submission_id for a deletion, assignment_id for a revision. */
      subjectId?: string
      reason?: string
      requestId?: string
      approve?: boolean
      note?: string
    }) => {
      const fn = args.action === 'request'
        ? (args.kind === 'deletion' ? 'request_record_deletion'
          : args.kind === 'reopen' ? 'request_kpi_reopen' : 'request_kpi_revision')
        : (args.kind === 'revision' ? 'review_kpi_revision' : 'review_record_deletion')

      const params: Record<string, unknown> = args.action === 'request'
        ? args.kind !== 'revision'
          ? { p_submission_id: args.subjectId, p_reason: args.reason ?? '' }
          : { p_assignment_id: args.subjectId, p_reason: args.reason ?? '' }
        : {
            p_request_id: args.requestId,
            p_approve: args.approve ?? false,
            p_note: args.note ?? null,
          }

      const { data, error } = await supabase.rpc(fn, params)
      if (error) throw new Error(friendlyError(error))
      // Only a new one. Reviewing is HR acting on it, not being told.
      // A request to open waits in HR's queue and round-up; it has no mail of its own.
      if (args.action === 'request' && args.kind !== 'reopen') {
        notifyHr(
          args.kind === 'deletion' ? 'record' : 'revision',
          (data as { id?: string } | null)?.id,
        )
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['record_requests'] })
      qc.invalidateQueries({ queryKey: ['pending_record_requests'] })
      qc.invalidateQueries({ queryKey: ['open_request'] })
      qc.invalidateQueries({ queryKey: ['assignment'] })
      invalidateSubmissionViews(qc)
    },
  })
}

// ---------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------

/**
 * Everything waiting on the signed-in person, in one round trip.
 *
 * Derived server-side from live state rather than read from an event
 * log, so a notification cannot outlive its cause: approve the KPI and
 * the row stops being returned. Which is also why nothing here is
 * dismissible — the way to clear it is to do it.
 */
export function useNotifications(employeeId: string | undefined, enabled: boolean) {
  return useQuery({
    enabled: enabled && !!employeeId,
    // Keyed by person, like every other per-employee query here. The RPC
    // scopes itself to the caller, so this is not what keeps one person's
    // notifications away from another — it is what stops the cache from
    // handing the previous sign-in's rows to the next one on a shared
    // phone, in the moment before the refetch lands.
    queryKey: ['notifications', employeeId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_notifications')
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as NotificationRow[]
    },
  })
}

/**
 * Clears one informational notification.
 *
 * Only the news kinds — the server refuses anything that represents
 * outstanding work, because a queue you can dismiss is a queue that gets
 * forgotten.
 */
export function useDismissNotification() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (kind: string) => {
      const { error } = await supabase.rpc('dismiss_notification', { p_kind: kind })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

/** Notifications switched on or off by SW Admin (0161). On unless it says false. */
export function usePushEnabled(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['push_enabled'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from('app_settings').select('value').eq('key', 'push_enabled').maybeSingle()
      return data?.value !== false
    },
  })
}

export function useSetPushEnabled() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (on: boolean) => {
      const { error } = await supabase.rpc('set_push_enabled', { p_on: on })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['push_enabled'] }),
  })
}

/** Messages from HR or SW Admin, in the bell (0158). */
export interface InboxMessage { id: string; title: string; body: string; created_at: string; unread: boolean; image?: string | null }

export function useMyMessages(employeeId: string | undefined, enabled: boolean) {
  return useQuery({
    enabled: enabled && !!employeeId,
    queryKey: ['my_messages', employeeId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_app_messages', { p_app: 'kpi' })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as InboxMessage[]
    },
  })
}

export function useMessageActions() {
  const qc = useQueryClient()
  const done = () => qc.invalidateQueries({ queryKey: ['my_messages'] })
  return {
    read: useMutation({
      mutationFn: async () => { const { error } = await supabase.rpc('mark_app_messages_read', { p_app: 'kpi' }); if (error) throw new Error(friendlyError(error)) },
      onSuccess: done,
    }),
    dismiss: useMutation({
      mutationFn: async (id: string) => { const { error } = await supabase.rpc('dismiss_message', { p_id: id }); if (error) throw new Error(friendlyError(error)) },
      onSuccess: done,
    }),
  }
}

/** Opening the panel is reading it: stamps every kind currently listed. */
export function useMarkNotificationsRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('mark_notifications_read')
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

// ---------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------

/**
 * Where this person stands for the year.
 *
 * The whole calculation is server-side because it has to be: a team
 * member can read their own submissions and nobody else's, so no query
 * this client could make would rank them against the company. The RPC
 * returns a position and a denominator, never another person's score.
 */
export function useKpiRanking(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['kpi_ranking', employeeId, fy],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('kpi_ranking', {
        p_employee_id: employeeId,
        p_financial_year: fy,
      })
      if (error) throw new Error(friendlyError(error))
      return ((data ?? [])[0] ?? null) as KpiRanking | null
    },
  })
}

/**
 * The latest revision of a KPI that went all the way through — the one that
 * handed it back to its owner as a draft — for saying so on their screens.
 */
export function useLastApprovedRevision(assignmentId: string | undefined) {
  return useQuery({
    enabled: !!assignmentId,
    queryKey: ['last_revision', assignmentId],
    queryFn: async () => {
      const rows = await unwrap<Array<{ hr_decided_at: string | null; reason: string | null }>>(
        supabase.from('kpi_revision_requests').select('hr_decided_at, reason')
          .eq('assignment_id', assignmentId!).eq('status', 'approved')
          .order('hr_decided_at', { ascending: false }).limit(1),
      )
      return rows[0] ?? null
    },
  })
}

/** The one person above you in the tree. RLS already allows reading them. */
export function useMyManager(managerId: string | null | undefined) {
  return useQuery({
    enabled: !!managerId,
    staleTime: 5 * 60_000,
    queryKey: ['manager', managerId],
    queryFn: async () => {
      const rows = await unwrap<Employee[]>(
        supabase.from('employees').select('*').eq('id', managerId!).limit(1),
      )
      return rows[0] ?? null
    },
  })
}

export function useAnnualSummary(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['annual', employeeId, fy],
    queryFn: async () => {
      const rows = await unwrap<AnnualSummary[]>(
        supabase.from('v_annual_summary').select('*')
          .eq('employee_id', employeeId!).eq('financial_year', fy),
      )
      return rows[0] ?? null
    },
  })
}

// ---------------------------------------------------------------------
// The address password codes come from
// ---------------------------------------------------------------------

/**
 * Readable by anyone signed in — it is not a secret, it is what your
 * inbox will show. Writing goes through an RPC, because app_settings is
 * HR's by RLS and this is SW Admin's to set.
 */
export function useOtpSender() {
  return useQuery({
    queryKey: ['otp_from'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await unwrap<Array<{ value: string }>>(
        supabase.from('app_settings').select('value').eq('key', 'otp_from').limit(1),
      )
      return rows[0]?.value ?? ''
    },
  })
}

/**
 * Who else is copied on HR notifications.
 *
 * Readable by anyone signed in, like the other settings — it is a list
 * of colleagues, not a secret. Writing goes through an RPC so the
 * @cyrix.in rule and the ceiling are enforced where the write lands.
 */
export function useHrNotifyCc() {
  return useQuery({
    queryKey: ['hr_notify_cc'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const rows = await unwrap<Array<{ value: string[] | null }>>(
        supabase.from('app_settings').select('value').eq('key', 'hr_notify_cc').limit(1),
      )
      return rows[0]?.value ?? []
    },
  })
}

export function useSaveHrNotifyCc() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (cc: string[]) => {
      const { error } = await supabase.rpc('set_hr_notify_cc', { p_cc: cc })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hr_notify_cc'] }),
  })
}

export function useSaveOtpSender() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (from: string) => {
      const { error } = await supabase.rpc('set_otp_from', { p_from: from })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['otp_from'] }),
  })
}

/**
 * The five core-value ratings, month by month, for one person.
 *
 * The scores views roll core values up into a single figure, which
 * answers "how are my core values" and cannot answer "which core value
 * is slipping" — the question somebody actually asks. The individual
 * ratings only exist here.
 */
export function useMyCoreValueTrend(employeeId: string | undefined, fy: string) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['core_value_trend', employeeId, fy],
    staleTime: 60_000,
    queryFn: async () => {
      // An embedded select, so PostgREST filters on the parent
      // submission. The generated types do not describe the join, hence
      // the cast — the shape is asserted by the rows it returns.
      const { data, error } = await supabase.from('core_value_ratings')
        .select('core_value_id, self_rating, manager_rating, self_points, manager_points,'
              + ' kpi_submissions!inner(period_month, employee_id, financial_year)')
        .eq('kpi_submissions.employee_id', employeeId!)
        .eq('kpi_submissions.financial_year', fy)
      if (error) throw new Error(friendlyError(error))
      const rows = (data ?? []) as unknown as Array<{
        core_value_id: string
        self_rating: string | null
        manager_rating: string | null
        self_points: number | null
        manager_points: number | null
        kpi_submissions: { period_month: string } | null
      }>
      return rows
        .filter(r => r.kpi_submissions)
        .map(r => ({
          core_value_id: r.core_value_id,
          period_month: r.kpi_submissions!.period_month,
          // The manager's is the one that counts; theirs is the fallback
          // while a month is still being reviewed.
          rating: r.manager_rating ?? r.self_rating,
          // A core value rated in parts (0225) has points and no one rating.
          points: corePoints(r.manager_points, r.manager_rating) ?? corePoints(r.self_points, r.self_rating),
        }))
    },
  })
}

// ---------------------------------------------------------------------
// Which modules a person is offered on the portal
// ---------------------------------------------------------------------

export interface AppModule {
  code: string
  name: string
  description: string | null
  path: string
  icon: string | null
  sort_order: number
  is_active: boolean
}

/** The catalogue. Three rows today, and not a secret. */
export function useAppModules() {
  return useQuery({
    queryKey: ['app_modules'],
    staleTime: 5 * 60_000,
    queryFn: () =>
      unwrap<AppModule[]>(
        supabase.from('app_modules').select('*').eq('is_active', true).order('sort_order'),
      ),
  })
}

/**
 * Every grant, as a set of "employeeId:moduleCode".
 *
 * Paged explicitly. Every active employee holds a KPI grant, so this is
 * already over PostgREST's 1,000-row ceiling on day one — and a silent
 * truncation here would show an administrator empty checkboxes for
 * people who do have access, which is the kind of wrong that gets acted
 * on.
 */
/**
 * Accounts that are not employees (0203): test logins and the *_ADMIN logins, by id. Everyone
 * else is an employee. Reports and lists leave them out unless asked (the user, 15 Oct).
 */
export type AccountType = 'employee' | 'test' | 'admin' | 'director'
export function useAccountTypes() {
  return useQuery({
    queryKey: ['non_employee_ids'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('non_employee_ids')
      if (error) throw new Error(error.message)
      const m = new Map<string, AccountType>(Object.entries((data ?? {}) as Record<string, AccountType>))
      return (id: string): AccountType => m.get(id) ?? 'employee'
    },
  })
}

export function useModuleGrants(enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['module_grants'],
    queryFn: async () => {
      const held = new Set<string>()
      for (let from = 0; ; from += 1000) {
        const rows = await unwrap<Array<{ employee_id: string; module_code: string }>>(
          supabase.from('employee_modules')
            .select('employee_id, module_code')
            .order('employee_id').range(from, from + 999),
        )
        rows.forEach(r => held.add(`${r.employee_id}:${r.module_code}`))
        if (rows.length < 1000) break
      }
      return held
    },
  })
}

export function useSetModuleAccess() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { employeeId: string; module: string; granted: boolean }) => {
      // Through the RPC rather than a direct insert, so granted_by fills
      // itself in and the audit line is not something a caller can
      // forget. "Who gave this person BEMMP" gets asked.
      const { error } = await supabase.rpc('set_module_access', {
        p_employee_id: args.employeeId,
        p_module_code: args.module,
        p_granted: args.granted,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['module_grants'] }),
  })
}

/** One person in a manager's line, with where they stand this month. */
export interface SubtreeRow {
  employee_id: string
  ecode: string
  full_name: string
  designation: string | null
  avatar: string | null
  reporting_manager_id: string | null
  depth: number
  direct_reports: number
  assignment_status: string | null
  submission_status: string | null
  final_total_score: number | null
  self_total_score: number | null
  final_job_role_score: number | null
  final_core_score: number | null
  final_esms_score: number | null
}

/**
 * Everybody below one person — the caller by default, or a report of
 * theirs when drilling in. The database decides whether that is allowed
 * and answers with nothing when it is not (migration 0082).
 *
 * `root` is part of the key, so walking down a branch and back up again
 * is instant the second time rather than a fresh round trip per step.
 */
export function useTeamSubtree(
  fy: string,
  month: string,
  root: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ['team_subtree', fy, month, root ?? 'me'],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('team_subtree', {
        p_fy: fy,
        p_month: month,
        p_root: root,
      })
      if (error) throw new Error(friendlyError(error))
      return (data ?? []) as SubtreeRow[]
    },
  })
}

// ---------------------------------------------------------------------
// Support — asking HR or Software something
// ---------------------------------------------------------------------

/**
 * My own tickets, both desks, newest first.
 *
 * The row policy already limits this to the caller's own plus whichever
 * desk they staff, so the filter here is what separates "mine" from "my
 * queue" for somebody who is both an employee and an admin — which every
 * admin is.
 */
export function useMyTickets(employeeId: string | undefined) {
  return useQuery({
    enabled: !!employeeId,
    queryKey: ['support_tickets', 'mine', employeeId],
    queryFn: () =>
      unwrap<SupportTicket[]>(
        supabase.from('support_tickets').select('*')
          .eq('employee_id', employeeId!)
          .order('raised_at', { ascending: false }),
      ),
  })
}

/**
 * One desk's queue. Empty for anybody who does not staff it.
 *
 * The asker comes along on the row. A queue of anonymous paragraphs is
 * unanswerable — half of what HR needs to reply is knowing whose record
 * to open.
 *
 * Unanswered first, oldest first within that: the order the work should
 * be done in. Newest-first quietly buries whoever has waited longest,
 * and they are the person the queue exists for.
 */
export function useDeskTickets(desk: SupportDesk, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['support_tickets', 'desk', desk],
    refetchInterval: 60_000,
    queryFn: () =>
      unwrap<DeskTicket[]>(
        supabase.from('support_tickets')
          .select('*, employee:employees!support_tickets_employee_id_fkey(full_name, ecode, avatar)')
          .eq('desk', desk)
          .order('answered_at', { ascending: true, nullsFirst: true })
          .order('raised_at', { ascending: true }),
      ),
  })
}

/** How many are unanswered on a desk, for the badge on its tab. */
export function useOpenTicketCount(desk: SupportDesk, enabled: boolean) {
  return useQuery({
    enabled,
    queryKey: ['support_tickets', 'open', desk],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('support_tickets')
        .select('id', { count: 'exact', head: true })
        .eq('desk', desk).eq('status', 'open')
      if (error) throw new Error(friendlyError(error))
      return count ?? 0
    },
  })
}

export function useRaiseTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { desk: SupportDesk; note: string }) => {
      const { data, error } = await supabase.rpc('raise_support_ticket', {
        p_desk: args.desk, p_note: args.note,
      })
      if (error) throw new Error(friendlyError(error))
      // HR reads their desk in an inbox; SW Admin watches theirs in the
      // app, and routing it here would put every "I cannot sign in" into
      // HR's mail. The function refuses it too — this saves the trip.
      if (args.desk === 'hr') {
        notifyHr('support', (data as { id?: string } | null)?.id)
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support_tickets'] }),
  })
}

export function useAnswerTicket() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (args: { id: string; response: string }) => {
      const { error } = await supabase.rpc('answer_support_ticket', {
        p_id: args.id, p_response: args.response,
      })
      if (error) throw new Error(friendlyError(error))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['support_tickets'] }),
  })
}
