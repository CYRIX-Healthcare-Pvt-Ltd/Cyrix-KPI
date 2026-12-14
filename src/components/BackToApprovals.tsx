import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'

/**
 * "Back to approvals" on the pages a row in Approvals opens: requests, questions, KPIs to approve (the user,
 * 14 Dec: "how to go back"). Nothing when the page was reached another way, the HR desk's own tabs.
 */
export default function BackToApprovals() {
  const { pathname } = useLocation()
  if (!pathname.startsWith('/approvals/')) return null
  return (
    <Link to="/approvals" className="inline-flex items-center gap-1.5 text-sm text-ink-600 hover:text-ink-900">
      <ArrowLeft className="h-4 w-4" /> Back to approvals
    </Link>
  )
}
