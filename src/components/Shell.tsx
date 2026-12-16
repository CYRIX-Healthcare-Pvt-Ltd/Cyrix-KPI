import { useEffect, useRef } from 'react'
import MeetRing from '@/components/MeetRing'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import clsx from 'clsx'
import {
  LayoutDashboard, ClipboardList, Users, CheckSquare, CalendarCheck,
  Building2, BarChart3, UserMinus,
  ShieldAlert, Trash2, MessageSquare, LifeBuoy, BellRing,
  Bot,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { nudgeAdmins } from '@/lib/notifyHr'
import {
  useManagerInbox, useRemovalRequests, useAnnualSummary,
  usePendingRecordRequests, useOpenTicketCount, usePushEnabled, currentFy,
} from '@/lib/queries'
import { useBaseScore, useScoreTheme } from '@/contexts/ScoreThemeContext'
import Notifications from './Notifications'
import StartMonthPrompt from './StartMonthPrompt'
import ChatBot from './ChatBot'
import AppFrame, { type NavItem as FrameItem } from './AppFrame'
import type { Tone } from '@/lib/tones'

/**
 * What each tab's icon is coloured, by what the tab is for.
 *
 * Not decoration — the colours are the ones the rest of the app already
 * uses for these meanings, so a tab is recognisable before the label is
 * read. Green is somewhere work gets completed, amber is somewhere
 * something is waiting on you, red is somewhere things get taken away,
 * and the neutral ones are places you go to look rather than to act.
 *
 * Keyed by route so it is one list rather than a colour repeated beside
 * every icon. Since 5 Dec these are the shared frame's tones (AppFrame),
 * so the icon sits on a soft patch of its colour as in every module; a
 * route with no entry is slate.
 */
const NAV_TINT: Record<string, Tone> = {
  '/':                 'sky',     // overview
  '/my-kpi':           'violet',  // the year's agreement
  '/history':          'green',   // the monthly job, done
  '/team':             'indigo',  // people
  '/approvals':        'green',   // approve — go
  '/auto-kpi':         'violet',  // the robot
  '/queries':          'amber',   // somebody is waiting
  '/deletions':        'red',     // records removed
  '/admin':            'sky',
  '/admin/employees':  'indigo',  // people
  '/admin/reports':    'sky',     // looking, not acting
  '/admin/requests':   'red',     // leavers
  '/admin/queries':    'amber',
  '/admin/support':    'teal',    // people asking for help
  '/admin/logins':     'red',     // security
  '/admin/timing':     'amber',   // deadlines
  '/admin/notify':     'red',     // to people's phones
}

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  end?: boolean
  badge?: number
  /**
   * A queue rather than a place: worth a tab while something is in it,
   * and worth the space back when there is not.
   */
  queue?: boolean
}

/** The pages on the My KPI side of an admin's switch; /admin is the desk side. */
const MINE_PATHS = ['/my-kpi', '/submission', '/history', '/team', '/approvals', '/queries', '/auto-kpi']
const AUTO_KPI_TEST = ['E6666', 'E7777', 'E8888', 'E9999']

export default function Shell() {
  const { employee, isManager, isHrAdmin, isSwAdmin, isItAdmin, desks, signOut } = useAuth()

  /*
    Once a day, from whoever is here.

    A desk that has left something waiting more than a day is sent a
    round-up of it, and the only clock this project has is somebody
    opening the app — there is no pg_cron on it. So every signed-in
    browser asks once a day and the server sends one; see nudgeAdmins.
  */
  useEffect(() => { nudgeAdmins() }, [])

  const { pathname } = useLocation()
  // A new page opens at its top, not at the scroll of the list it was opened from (the user, 12 Nov: a team member's
  // page opened at Sep-26). Back and forward keep the browser's own position.
  const navType = useNavigationType()
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navType])
  const fy = currentFy()

  // Everything waiting for a manager, counted once for the Approvals tab (Joy sir, 14 Dec).
  const { data: inbox } = useManagerInbox(isManager ? employee?.id : undefined, fy)
  const { data: removals } = useRemovalRequests('pending')
  // HR's Notify tab goes while SW Admin has device notifications off (0161).
  const { data: pushOn = true } = usePushEnabled(isHrAdmin)
  // HR's own Records tab. A manager's requests are in Approvals.
  const { data: recordRequests } = usePendingRecordRequests(isHrAdmin)
  const { data: hrTickets } = useOpenTicketCount('hr', isHrAdmin)

  // Set here rather than on the dashboard so the tint survives navigation —
  // every screen carries the signed-in person's band, not just the one that
  // happens to display their score. isSuccess distinguishes "nothing scored
  // yet", which is neutral grey, from "not answered yet", which is nothing.
  const { data: annual, isSuccess: annualLoaded } = useAnnualSummary(employee?.id, fy)
  useBaseScore(employee?.id, annual?.avg_total_score, annualLoaded)
  const { scopeStyle } = useScoreTheme()

  // HR administers the system rather than being appraised by it, so they
  // get the admin surfaces instead of a personal KPI.
  // Deletion and revision requests stop at 'pending_manager' first, so
  // the manager needs a route to them or every request appears to vanish.
  // Not SW Admin: the two stages are the reporting manager and HR by
  // design, and a deletion reason names an employee, a month and why
  // their record is disputed. That is appraisal content, and SW Admin
  // administers logins.
  const records: NavItem = {
    to: '/deletions', label: 'Records', icon: Trash2,
    badge: recordRequests ?? 0,
    queue: true,
  }

  /*
    An admin is appraised too (the user, 2 Nov: "salman need to enter kpi also and should have admin
    access also"), so a desk role adds a switch rather than replacing the personal tabs: My KPI, or
    the desk. Which side you are on follows the page, so a link into either lands on the right tabs;
    pages that belong to neither (Profile, Help) keep the side you came from.
  */
  // Cyrix Digest is not KPI's: it is posted from its own page, opened from the portal (the user, 2 Nov).
  const isAdmin = isHrAdmin || isSwAdmin || isItAdmin
  const deskHome = isHrAdmin ? '/admin' : isItAdmin && !isSwAdmin && !desks.it?.includes('Logins') ? '/admin/logins?tab=support' : '/admin/logins'
  const deskLabel = isHrAdmin ? 'HR admin' : isSwAdmin ? 'SW admin' : 'IT admin'
  const side = useRef<'mine' | 'desk'>(pathname.startsWith('/admin') ? 'desk' : 'mine')
  if (pathname.startsWith('/admin')) side.current = 'desk'
  else if (pathname === '/' || MINE_PATHS.some(p => pathname.startsWith(p))) side.current = 'mine'
  // A shared desk login (account type admin) is nobody's appraisal: desk only, no switch.
  const deskOnly = (employee as { account_type?: string } | null)?.account_type === 'admin'
  const onDesk = isAdmin && (deskOnly || side.current === 'desk')

  const mineItems: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/my-kpi', label: 'My KPI', icon: ClipboardList },
    // "History" is where the monthly assessment is actually done, but
    // the name only described the half of the screen that looks
    // backwards — so people went looking for somewhere to submit and
    // did not find it. "Assessments" is the word the app already uses
    // for this ("You cannot start monthly assessments until…"), and a
    // calendar tick says months rather than archive.
    { to: '/history', label: 'Assessments', icon: CalendarCheck },
    /*
      One fixed Approvals tab for everything waiting (Joy sir, 14 Dec: "any approval comes, a new tab").
      Months to score, KPIs to approve, record requests and questions used to arrive as tabs of their own
      that came and went — Records with a bin on it among them. Now they are rows on this one page, and
      its red count is all of them. Nothing here comes and goes.
    */
    ...(isManager
      ? [
          { to: '/team', label: 'My Team', icon: Users },
          { to: '/approvals', label: 'Approvals', icon: CheckSquare, badge: inbox?.total ?? 0 },
          // KL automatic KPIs: test logins only for now (the user, 16 Dec).
          ...(AUTO_KPI_TEST.includes((employee?.ecode ?? '').toUpperCase()) ? [{ to: '/auto-kpi', label: 'Auto KPIs', icon: Bot }] : []),
        ]
      : []),
  ]

  const allItems: NavItem[] = !onDesk ? mineItems
    : (isSwAdmin || isItAdmin) && !isHrAdmin
    // One destination, named for what it opens. It used to be two — Logins
    // and KPI Timing — which put a single module's settings beside the
    // screen that administers all of them, and left the bar saying Logins
    // was current while the tabs inside it said BEMMP was.
    ? [{ to: '/admin/logins', label: 'Administration', icon: ShieldAlert, end: true }]
    : isHrAdmin
    ? [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/employees', label: 'Employees', icon: Building2 },
        { to: '/admin/reports', label: 'Reports', icon: BarChart3 },
        {
          // Managers flag people who have resigned; HR deactivates them.
          // This was briefly labelled "Joiners", which is the opposite of
          // what it holds.
          to: '/admin/requests', label: 'Leavers', icon: UserMinus,
          badge: removals?.length ?? 0,
        },
        // HR watches every query, and never answers one. Always present
        // rather than badge-gated: it is an oversight surface, and an
        // oversight surface that only appears when something is wrong is
        // one nobody knows exists.
        { to: '/admin/queries', label: 'Queries', icon: MessageSquare },
        // What people have asked HR directly — not about a score, which
        // is the tab above and belongs to the manager. Badged, because
        // unlike Queries this one is a queue HR has to work rather than
        // watch.
        {
          to: '/admin/support', label: 'Support', icon: LifeBuoy,
          badge: hrTickets ?? 0,
        },
        records,
        ...(pushOn ? [{ to: '/admin/notify', label: 'Notify', icon: BellRing }] : []),
        ...(isSwAdmin
          ? [{ to: '/admin/logins', label: 'Administration', icon: ShieldAlert }]
          : []),
      ]
    : mineItems

  /*
    Six tabs on a 375px screen is five characters each, which is how
    "Approvals" and "Records" ended up sharing a row with nothing in
    either of them. A queue with an empty tray is not a destination, so
    it gives its slot back until something arrives — and reappears with
    a badge on it, which is a better prompt than a permanent tab nobody
    reads.

    Still shown while you are standing on it: a page whose own tab has
    vanished underneath it is disorienting, and clearing the last item
    in a queue is exactly when that would happen.
  */
  const items = allItems.filter(
    item => !item.queue || (item.badge ?? 0) > 0 || pathname.startsWith(item.to),
  )

  const handleSignOut = async () => {
    await signOut()
    // The portal owns the session, so signing out here signs you out of
    // everything — the door back has to be the portal's, not this app's
    // login page. A hard assignment rather than navigate(): the portal
    // sits above this app's basename and React Router cannot reach it.
    window.location.assign('/')
  }

  const frameItems: FrameItem[] = items.map(item => ({
    to: item.to, label: item.label, icon: item.icon, end: item.end, badge: item.badge,
    tone: NAV_TINT[item.to] ?? 'slate',
  }))

  return (
    <>
      <AppFrame
        app="KPI"
        items={frameItems}
        user={{ name: employee?.full_name, code: employee?.ecode, avatar: employee?.avatar, role: isHrAdmin ? 'HR Admin' : null }}
        onSignOut={handleSignOut}
        profileTo="/me"
        // SW Admin takes the wide screen: its side list and the grade table's 17 columns (the user, 13 Nov: "see right end").
        wide={pathname.startsWith('/admin/logins')}
        // Not for SW Admin: their remit is logins, and every kind of notification there is names an appraisal.
        actions={<Notifications enabled={(!isSwAdmin && !isItAdmin) || isHrAdmin} />}
      >
        {/* My KPI or the desk, one press either way (the user, 2 Nov). */}
        {isAdmin && !deskOnly && (
          <div className="mb-4 grid max-w-xs grid-cols-2 gap-1 rounded-xl bg-ink-100 p-1" role="group" aria-label="Show">
            <NavLink to="/" aria-current={!onDesk ? 'page' : undefined}
              className={clsx('rounded-lg py-2 text-center text-sm font-medium', !onDesk ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500')}>
              My KPI
            </NavLink>
            <NavLink to={deskHome} aria-current={onDesk ? 'page' : undefined}
              className={clsx('rounded-lg py-2 text-center text-sm font-medium', onDesk ? 'bg-surface text-ink-900 shadow-sm' : 'text-ink-500')}>
              {deskLabel}
            </NavLink>
          </div>
        )}
        {/*
          The page's own tint lands here rather than on :root, so a screen
          reporting on somebody else colours itself and nothing above it.
          Without this the team average reached the nav.
        */}
        <div style={scopeStyle}>
          <MeetRing ecode={employee?.ecode} name={employee?.full_name} />
          <Outlet />
        </div>
      </AppFrame>

      {/* Questions about the account and the device rather than about whichever screen is open. */}
      {!onDesk && <ChatBot />}
      <StartMonthPrompt />
    </>
  )
}
