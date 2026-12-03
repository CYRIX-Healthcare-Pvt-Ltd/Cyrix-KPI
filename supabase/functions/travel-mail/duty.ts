import { day, esc, page, rupees } from './more.ts'

/*
  A special duty assigned or approved (Travel te_0189; the user, 3 Dec): to the engineers — people assigned together in
  one mail, named in it — copies to the one who approved, each one's reporting manager, the Travel Desk, their cost
  centre's coordinator and the Mail copies ticked for deputation; the approval letter attached.
*/
export type DutyPerson = { name: string; ecode: string; email: string | null; manager_name: string | null; manager_email: string | null; coord_email: string | null; chain_emails?: string[] | null }
export type DutyRow = {
  id: string; ids: string[]; name: string; place: string; from_day: string; to_day: string; da: number | string
  letter_path: string | null; letter_name: string | null; assigned: boolean; by_name: string | null; by_email: string | null
  people: DutyPerson[]; desk_emails: string[] | null; copy_emails: string[] | null
}

const clean = (s: string | null | undefined) => (s ?? '').trim().toLowerCase() || null
const iso = (s: string) => s.slice(0, 10)

export function dutyTo(r: DutyRow) {
  const to = [...new Set(r.people.map(p => clean(p.email)).filter((x): x is string => !!x))]
  const cc = [...new Set([clean(r.by_email), ...r.people.flatMap(p => [clean(p.manager_email), clean(p.coord_email), ...(p.chain_emails ?? []).map(clean)]),
    ...(r.desk_emails ?? []).map(clean), ...(r.copy_emails ?? []).map(clean)].filter((x): x is string => !!x && !to.includes(x)))]
  return to.length ? { to, cc } : { to: cc.slice(0, 1), cc: cc.slice(1) }
}

export function dutyWords(r: DutyRow, app = 'https://app.cyrix.in') {
  const from = iso(r.from_day), until = iso(r.to_day)
  const n = Math.round((Date.parse(until) - Date.parse(from)) / 86400000) + 1
  const range = `${day(from)} – ${day(until)}`
  const da = rupees(Number(r.da))
  const by = r.by_name ?? 'The reporting manager'
  const one = r.people.length === 1 ? r.people[0] : null
  const who = one ? `${one.name} (${one.ecode})` : `the engineers mentioned below`
  const verb = r.assigned ? 'assigned' : 'approved'
  const link = `${app}/travel/profile?tab=duty`
  const subject = `Special duty ${verb} · ${r.name} · ${range} · ${one ? `${one.name} (${one.ecode})` : `${r.people.length} people`}`
  // One engineer is spoken to ("Dear Rahul" … "assigned you"); several are named in the table below (the user, 3 Dec).
  const lead = (one ? (r.assigned ? `${by} has assigned you ${r.name}.` : `${by} has approved your ${r.name}.`)
    : r.assigned ? `${by} has assigned ${r.name} to ${who}.` : `${by} has approved ${r.name} for ${who}.`) + ` Claim days within these dates get ${da} DA a day.`
  const lines: Array<[string, string]> = [
    ['Place', r.place],
    ['Dates', `${range} · ${n} ${n === 1 ? 'day' : 'days'}`],
    ['DA a day', da],
    ...(one ? [['Reporting manager', one.manager_name ?? '—'] as [string, string]] : []),
    ...(r.letter_name ? [['Approval letter', `${r.letter_name} (attached)`] as [string, string]] : []),
    [r.assigned ? 'Assigned by' : 'Approved by', by],
  ]
  const table = one ? '' : `<table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px">
<tr><td style="color:#888780;padding:5px 0">Engineer</td><td style="color:#888780;padding:5px 0">Reporting manager</td></tr>
${r.people.map(p => `<tr style="border-top:1px solid #D3D1C7"><td style="padding:6px 0">${esc(p.name)} (${esc(p.ecode)})</td><td style="padding:6px 0">${esc(p.manager_name ?? '—')}</td></tr>`).join('')}
</table>`
  // No "Sent to … with copies to …" line: To and Cc already say it (the user, 3 Dec).
  const copies = ''
  const text = [one ? `Dear ${one.name.split(' ')[0]},` : 'Dear all,', '', lead, '',
    ...(one ? [] : [...r.people.map(p => `${p.name} (${p.ecode}) · ${p.manager_name ?? '—'}`), '']),
    ...lines.map(([k, v]) => `${k}: ${v}`), '', `Open Special duty: ${link}`].join('\n')
  return { subject, text, html: page({ first: one ? one.name.split(' ')[0] : 'all', lead, tag: 'SPECIAL DUTY', big: r.name, small: `${r.place} · ${range} · ${da} a day`, lines, link, button: 'Open Special duty', copies, table }) }
}
