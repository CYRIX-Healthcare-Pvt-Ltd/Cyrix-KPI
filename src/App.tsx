import { Suspense } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { PageLoader } from '@/components/ui'
import { lazyRoute } from '@/lib/lazyRoute'
import Shell from '@/components/Shell'
import Login from '@/pages/Login'
import ChangePassword from '@/pages/ChangePassword'
import Dashboard from '@/pages/Dashboard'

// Split off the heavier screens — recharts and the xlsx parser should not
// sit in the bundle a service engineer downloads just to log in on 4G.
const MyKpi             = lazyRoute(() => import('@/pages/MyKpi'))
const KpiSetup          = lazyRoute(() => import('@/pages/KpiSetup'))
const MonthlySubmission = lazyRoute(() => import('@/pages/MonthlySubmission'))
const MyHistory         = lazyRoute(() => import('@/pages/MyHistory'))
const Profile           = lazyRoute(() => import('@/pages/Profile'))
const Team              = lazyRoute(() => import('@/pages/Team'))
const TeamAnalysis      = lazyRoute(() => import('@/pages/TeamAnalysis'))
const TeamTemplates     = lazyRoute(() => import('@/pages/TeamTemplates'))
const Approvals         = lazyRoute(() => import('@/pages/Approvals'))
const ApprovalsInbox    = lazyRoute(() => import('@/pages/ApprovalsInbox'))
const ScoreSubmission   = lazyRoute(() => import('@/pages/ScoreSubmission'))
const TeamMember        = lazyRoute(() => import('@/pages/TeamMember'))
const AdminOverview     = lazyRoute(() => import('@/pages/admin/AdminOverview'))
const AutoKpiPage        = lazyRoute(() => import('@/pages/AutoKpi'))
const AdminEmployees    = lazyRoute(() => import('@/pages/admin/AdminEmployees'))
const AdminReports      = lazyRoute(() => import('@/pages/admin/AdminReports'))
const AdminRequests     = lazyRoute(() => import('@/pages/admin/AdminRequests'))
const SwAdmin           = lazyRoute(() => import('@/pages/admin/SwAdmin'))
const KpiTiming         = lazyRoute(() => import('@/pages/admin/KpiTiming'))
const SendNotification  = lazyRoute(() => import('@/pages/admin/SendNotification'))
const DigestDesk        = lazyRoute(() => import('@/pages/DigestDesk'))
const DeletionRequests  = lazyRoute(() => import('@/pages/DeletionRequests'))
const ScoreQueries      = lazyRoute(() => import('@/pages/ScoreQueries'))
const Help              = lazyRoute(() => import('@/pages/Help'))
const Support           = lazyRoute(() => import('@/pages/Support'))
const HrSupport         = lazyRoute(() => import('@/pages/admin/HrSupport'))

function RequireAuth({ children }: { children: JSX.Element }) {
  const { session, employee, loading, forcePasswordChange } = useAuth()
  const location = useLocation()

  if (loading) return <PageLoader />
  if (!session) return <Navigate to="/login" state={{ from: location }} replace />

  // Authenticated with Supabase but no employee row — the auth user was
  // created without being linked. Nothing is safe to show.
  if (!employee) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">Account not linked</h1>
        <p className="mt-2 text-sm text-ink-600">
          Your login exists but is not attached to an employee record. Please
          contact HR.
        </p>
      </div>
    )
  }

  // Normally the initial password is the ecode itself, so a real one is
  // forced before anything else becomes reachable. Disabled during the
  // testing phase via the force_password_change setting.
  if (
    forcePasswordChange &&
    employee.must_change_password &&
    location.pathname !== '/change-password'
  ) {
    return <Navigate to="/change-password" replace />
  }

  return children
}

function RequireManager({ children }: { children: JSX.Element }) {
  const { isManager, isHrAdmin, loading } = useAuth()
  if (loading) return <PageLoader />
  if (!isManager && !isHrAdmin) return <Navigate to="/" replace />
  return children
}

function RequireHr({ children }: { children: JSX.Element }) {
  const { isHrAdmin, loading } = useAuth()
  if (loading) return <PageLoader />
  if (!isHrAdmin) return <Navigate to="/" replace />
  return children
}

/** The Logins tab: SW admin, and IT for official emails (0151). */
function RequireSwOrIt({ children }: { children: JSX.Element }) {
  const { isSwAdmin, isItAdmin, loading } = useAuth()
  if (loading) return <PageLoader />
  if (!isSwAdmin && !isItAdmin) return <Navigate to="/" replace />
  return children
}

/** Cyrix Digest: HR, IT and Marketing post (0163, 0164). */
function RequireDigest({ children }: { children: JSX.Element }) {
  // Digest ticked for the person's desk, or a shared desk login (0246).
  const { canPostDigest, loading } = useAuth()
  if (loading) return <PageLoader />
  if (!canPostDigest) return <Navigate to="/" replace />
  return children
}

function RequireSw({ children }: { children: JSX.Element }) {
  const { isSwAdmin, loading } = useAuth()
  if (loading) return <PageLoader />
  if (!isSwAdmin) return <Navigate to="/" replace />
  return children
}

function HomeRoute() {
  // Everyone opens on their own month now; a desk is one press away on the switch (the user, 2 Nov).
  const { employee, isHrAdmin, isSwAdmin, isItAdmin, isMktAdmin, loading } = useAuth()
  if (loading) return <PageLoader />
  // A shared desk login is nobody's appraisal, so it still opens on its desk.
  if ((employee as { account_type?: string } | null)?.account_type === 'admin') {
    if (isHrAdmin) return <Navigate to="/admin" replace />
    if (isMktAdmin && !isSwAdmin && !isItAdmin) return <Navigate to="/digest" replace />
    if (isSwAdmin || isItAdmin) return <Navigate to="/admin/logins" replace />
  }
  return <Dashboard />
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/change-password"
          element={
            <RequireAuth>
              <ChangePassword />
            </RequireAuth>
          }
        />

        {/* Cyrix Digest's desk: its own page, not a KPI tab, opened from the portal (the user, 2 Nov). */}
        <Route path="/digest" element={<RequireAuth><RequireDigest><DigestDesk /></RequireDigest></RequireAuth>} />

        <Route
          element={
            <RequireAuth>
              <Shell />
            </RequireAuth>
          }
        >
          <Route index element={<HomeRoute />} />
          <Route path="my-kpi" element={<MyKpi />} />
          <Route path="my-kpi/setup" element={<KpiSetup />} />
          <Route path="submission/:month" element={<MonthlySubmission />} />
          <Route path="history" element={<MyHistory />} />
          {/* Everyone has a record, including HR and SW Admin — the page
              shows a rank only to those the system actually appraises. */}
          <Route path="me" element={<Profile />} />
          {/* Everyone, whatever their role — the page is what THIS login
              can do, so it has to exist for every login there is. */}
          <Route path="help" element={<Help />} />
          {/* Everybody, including the admins who staff the desks — an
              admin is an employee with questions of their own. */}
          <Route path="support" element={<Support />} />

          <Route path="team" element={<RequireManager><Team /></RequireManager>} />
          <Route path="team/analysis" element={<RequireManager><TeamAnalysis /></RequireManager>} />
          {/* Under team rather than beside it: a template is a team-level
              thing a manager keeps, and the manager's tab bar is already
              full. Reached from a button on My Team. */}
          <Route path="team/templates" element={<RequireManager><TeamTemplates /></RequireManager>} />
          <Route path="team/:employeeId" element={<RequireManager><TeamMember /></RequireManager>} />
          {/* Approvals is everything waiting for a manager (Joy sir, 14 Dec); what it opens sits under it, so the tab
              stays lit. /deletions and /queries stay for HR and for links already sent. */}
          <Route path="approvals" element={<RequireManager><ApprovalsInbox /></RequireManager>} />
          <Route path="approvals/kpi" element={<RequireManager><Approvals /></RequireManager>} />
          <Route path="approvals/requests" element={<RequireManager><DeletionRequests /></RequireManager>} />
          <Route path="approvals/questions" element={<RequireManager><ScoreQueries /></RequireManager>} />
          <Route path="score/:submissionId" element={<RequireManager><ScoreSubmission /></RequireManager>} />

          <Route path="auto-kpi" element={<AutoKpiPage />} />
          <Route path="admin" element={<RequireHr><AdminOverview /></RequireHr>} />
          <Route path="admin/employees" element={<RequireHr><AdminEmployees /></RequireHr>} />
          <Route path="admin/reports" element={<RequireHr><AdminReports /></RequireHr>} />
          <Route path="admin/requests" element={<RequireHr><AdminRequests /></RequireHr>} />
          <Route path="admin/support" element={<RequireHr><HrSupport /></RequireHr>} />
          <Route path="admin/logins" element={<RequireSwOrIt><SwAdmin /></RequireSwOrIt>} />
          {/* When the clock starts is a rollout decision, so it sits with
              the people who ran the rollout rather than with the people
              the clock reports on. */}
          <Route path="admin/timing" element={<RequireSw><KpiTiming /></RequireSw>} />
          {/* HR's own tab; SW Admin has the same page inside Administration (0154). */}
          <Route path="admin/notify" element={<RequireHr><SendNotification /></RequireHr>} />
          {/* Old links: Digest has its own page now (the user, 2 Nov). */}
          <Route path="admin/digest" element={<Navigate to="/digest" replace />} />
          {/* The approval chain is the reporting manager and then HR. The
              link was removed from the SW Admin nav, but a nav is not a
              permission — the route has to say so too. */}
          <Route
            path="deletions"
            element={<RequireManager><DeletionRequests /></RequireManager>}
          />
          {/* The same screen twice, and the difference is the whole
              point: the manager answers, HR watches. Read-only is passed
              in rather than inferred, so a route can never accidentally
              hand HR a reply box on somebody else's team. */}
          <Route
            path="queries"
            element={<RequireManager><ScoreQueries /></RequireManager>}
          />
          <Route
            path="admin/queries"
            element={<RequireHr><ScoreQueries readOnly /></RequireHr>}
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
