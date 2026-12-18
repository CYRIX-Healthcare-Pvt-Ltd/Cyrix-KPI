/*
  Download all (the user, 18 Dec: "inside template, we need download all option also … she need to get an excel
  inside that mis kpi n parameter, then it, etc" · "we need whole kpi"). One Excel of the whole KPI of everybody in
  the person's line (every level below), a sheet per function (MIS, IT, TRC…), one block per distinct KPI (same KPI shown once, with how many carry it):
  section, KRA, KPI, weightage, target, unit, scoring. Company colours. Every read is paged or chunked, so a big
  line is never cut at 1,000 rows.
*/
import type { Employee, KpiAssignment } from '@/types/db'

type Item = {
  assignment_id: string; section: string; kra: string; kpi_description: string | null; weightage: number
  target_value: number | null; target_unit: string | null; scoring_rule: string; sort_order: number
}
const SECTION: Record<string, string> = { job_role: 'Job Role', core_values: 'Core Values', esms: 'ESMS' }
const ORDER: Record<string, number> = { job_role: 0, esms: 1, core_values: 2 }

/** Through team_kpi_export (0355): a manager's own row rules show only their direct reports. */
async function load(fy: string, direct: boolean) {
  const { supabase } = await import('@/lib/supabase')
  const { data, error } = await supabase.rpc('team_kpi_export', { p_fy: fy, p_direct: direct })
  if (error) throw new Error(error.message)
  const d = (data ?? {}) as { people?: Employee[]; assignments?: KpiAssignment[]; items?: Item[] }
  return { emps: d.people ?? [], asg: d.assignments ?? [], items: d.items ?? [] }
}

export async function exportTeamKpis(fy: string, direct: boolean) {
  const [{ default: ExcelJS }, d] = await Promise.all([import('exceljs'), load(fy, direct)])
  const buf = await buildTeamKpiWorkbook(ExcelJS, d.emps, d.asg, d.items, fy)
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${direct ? 'Direct reportees' : 'Full team'} KPI FY ${fy}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** The workbook itself, apart from the download, so it can be checked on real rows. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function buildTeamKpiWorkbook(ExcelJS: any, emps: Pick<Employee, 'id' | 'designation' | 'function_name'>[], asg: KpiAssignment[], items: Item[], fy: string) {
  const asgOf = new Map(asg.map(a => [a.employee_id, a]))
  const itemsOf = new Map<string, Item[]>()
  for (const it of items) itemsOf.set(it.assignment_id, [...(itemsOf.get(it.assignment_id) ?? []), it])
  const byFn = new Map<string, typeof emps>()
  for (const e of emps) { const f = (e.function_name ?? '').trim() || 'Other'; byFn.set(f, [...(byFn.get(f) ?? []), e]) }

  const wb = new ExcelJS.Workbook()
  const fill = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } })
  const thin = { style: 'thin' as const, color: { argb: 'FFD1D5DB' } }
  const border = { top: thin, left: thin, bottom: thin, right: thin }
  const used = new Set<string>()
  const sheetName = (name: string) => {
    const base = name.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet'
    let n = base, k = 2
    while (used.has(n.toLowerCase())) { const tag = ` (${k++})`; n = base.slice(0, 31 - tag.length) + tag }
    used.add(n.toLowerCase())
    return n
  }
  const COLS = 7

  for (const fn of [...byFn.keys()].sort()) {
    const ws = wb.addWorksheet(sheetName(fn))
    ws.columns = [{ width: 14 }, { width: 34 }, { width: 60 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 22 }]
    const top = ws.addRow([`${fn} · KPI FY ${fy}`])
    top.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
    ws.mergeCells(1, 1, 1, COLS)
    top.getCell(1).fill = fill('FF111111')
    top.height = 24
    const head = ws.addRow(['Section', 'KRA', 'KPI (Measurable Parameter)', 'Weightage', 'Target', 'Unit', 'Scoring'])
    head.eachCell((c: any) => { c.fill = fill('FFCE2434'); c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.border = border })
    ws.views = [{ state: 'frozen', ySplit: 2 }]

    /*
      One block per distinct KPI, no names (the user, 18 Dec: "dont need name, what if 5 people have same kpi"):
      people whose rows are the same share a block headed by their job title(s) and how many carry it.
    */
    type Block = { rows: Item[]; coreWeight: number; titles: Set<string>; count: number }
    const blocks = new Map<string, Block>()
    let noKpi = 0
    for (const p of byFn.get(fn)!) {
      const a = asgOf.get(p.id)
      if (!a) { noKpi++; continue }
      const rows = [...(itemsOf.get(a.id) ?? [])].sort((x, y) => (ORDER[x.section] ?? 9) - (ORDER[y.section] ?? 9) || x.sort_order - y.sort_order)
      const coreWeight = rows.some(r => r.section === 'core_values') ? 0 : Number(a.core_values_weight || 0)
      const key = JSON.stringify([coreWeight, rows.map(r => [r.section, r.kra.trim().toLowerCase(), (r.kpi_description ?? '').trim().toLowerCase(), Number(r.weightage), r.target_value === null ? null : Number(r.target_value), r.target_unit ?? '', r.scoring_rule])])
      const b = blocks.get(key) ?? { rows, coreWeight, titles: new Set<string>(), count: 0 }
      b.count++
      if (p.designation?.trim()) b.titles.add(p.designation.trim())
      blocks.set(key, b)
    }
    const ordered = [...blocks.values()].sort((x, y) => y.count - x.count)
    for (const b of ordered) {
      ws.addRow([])
      const titles = [...b.titles].sort()
      const who = ws.addRow([`${titles.length ? titles.join(', ') : 'KPI'} · ${b.count} ${b.count === 1 ? 'person' : 'people'}`])
      ws.mergeCells(who.number, 1, who.number, COLS)
      who.font = { bold: true, color: { argb: 'FF111111' } }
      who.getCell(1).fill = fill('FFE5E7EB')
      b.rows.forEach((r, i) => {
        const row = ws.addRow([SECTION[r.section] ?? r.section, r.kra, r.kpi_description ?? '', Number(r.weightage), r.target_value === null ? '' : Number(r.target_value), r.target_unit ?? '', r.scoring_rule.replace(/_/g, ' ')])
        row.eachCell({ includeEmpty: true }, (c: any) => { c.border = border; c.alignment = { vertical: 'top', wrapText: true }; if (i % 2) c.fill = fill('FFF3F4F6') })
      })
      if (b.coreWeight > 0) {
        const row = ws.addRow(['Core Values', 'Core values', '', b.coreWeight, '', '', 'rating scale'])
        row.eachCell({ includeEmpty: true }, (c: any) => { c.border = border })
      }
      const total = b.rows.reduce((s, r) => s + Number(r.weightage || 0), 0) + b.coreWeight
      const tot = ws.addRow(['', 'Total', '', total, '', '', ''])
      tot.font = { bold: true }
      tot.eachCell({ includeEmpty: true }, (c: any) => { c.border = border })
    }
    if (noKpi) { ws.addRow([]); ws.addRow(['', `No KPI set · ${noKpi} ${noKpi === 1 ? 'person' : 'people'}`]).font = { italic: true, color: { argb: 'FF6B7280' } } }
  }
  if (byFn.size === 0) wb.addWorksheet('Team').addRow(['Nobody in your team'])
  return wb.xlsx.writeBuffer() as Promise<ArrayBuffer>
}
