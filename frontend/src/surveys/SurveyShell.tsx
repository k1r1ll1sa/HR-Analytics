import type { ReactNode } from 'react'
import { DashboardHeader } from '../dashboard/DashboardHeader'
import { DashboardNav } from '../dashboard/DashboardNav'
import '../dashboard/CompanyDashboard.css'
import './Surveys.css'

interface SurveyShellProps {
  userName: string
  companyName: string
  roleLabel: string
  title: string
  description?: string
  active: 'list' | 'editor' | 'results'
  onLogout: () => void
  children: ReactNode
}

export function SurveyShell({
  userName,
  companyName,
  roleLabel,
  title,
  description,
  active,
  onLogout,
  children,
}: SurveyShellProps) {
  return (
    <main className="dashboard">
      <DashboardHeader
        userName={userName}
        companyName={companyName}
        roleLabel={roleLabel}
        onLogout={onLogout}
      />

      <div className="dashboard-layout">
        <div className="dashboard-intro">
          <h1>{title}</h1>
          {description ? <p>{description}</p> : null}
        </div>

        <DashboardNav active={active === 'results' ? 'results' : 'surveys'} />

        <section className="dashboard-panel">{children}</section>
      </div>
    </main>
  )
}
