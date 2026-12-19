import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import Landing from './Landing.tsx'
import LoginPage from './auth/LoginPage.tsx'
import RegisterPage from './auth/RegisterPage.tsx'
import CompanyDashboard from './dashboard/CompanyDashboard.tsx'
import ProfilePage from './profile/ProfilePage.tsx'
import SurveysPage from './surveys/SurveysPage.tsx'
import SurveyEditorPage from './surveys/SurveyEditorPage.tsx'
import MySurveysPage from './surveys/MySurveysPage.tsx'
import TakeSurveyPage from './surveys/TakeSurveyPage.tsx'
import SurveyResultsPage from './dashboard/SurveyResultsPage.tsx'
import { hasDashboardAccess, isAuthenticated } from './api/auth.ts'

const path = window.location.pathname.replace(/\/+$/, '') || '/'
const isAuthorized = isAuthenticated()
const canOpenDashboard = hasDashboardAccess()
const surveyMatch = path.match(/^\/surveys\/(?!new$)([^/]+)$/)
const takeMatch = path.match(/^\/my-surveys\/([^/]+)$/)
const isSurveysPath = path === '/surveys' || path === '/surveys/new' || Boolean(surveyMatch)
const isMySurveysPath = path === '/my-surveys' || Boolean(takeMatch)

if ((path === '/dashboard' || path === '/results' || isSurveysPath) && !isAuthorized) {
  window.location.replace('/login')
} else if ((path === '/dashboard' || path === '/results' || isSurveysPath) && !canOpenDashboard) {
  window.location.replace('/')
}

if ((path === '/profile' || isMySurveysPath) && !isAuthorized) {
  window.location.replace('/login')
} else if (isMySurveysPath && canOpenDashboard) {
  window.location.replace('/surveys')
}

const page =
  path === '/login' ? (
    <LoginPage />
  ) : path === '/register' ? (
    <RegisterPage />
  ) : path === '/dashboard' ? (
    isAuthorized && canOpenDashboard ? <CompanyDashboard /> : null
  ) : path === '/results' ? (
    isAuthorized && canOpenDashboard ? <SurveyResultsPage /> : null
  ) : path === '/surveys' ? (
    isAuthorized && canOpenDashboard ? <SurveysPage /> : null
  ) : path === '/surveys/new' ? (
    isAuthorized && canOpenDashboard ? <SurveyEditorPage /> : null
  ) : surveyMatch ? (
    isAuthorized && canOpenDashboard ? (
      <SurveyEditorPage surveyId={surveyMatch[1]} />
    ) : null
  ) : path === '/my-surveys' ? (
    isAuthorized ? <MySurveysPage /> : null
  ) : takeMatch ? (
    isAuthorized ? <TakeSurveyPage assignmentId={takeMatch[1]} /> : null
  ) : path === '/profile' ? (
    isAuthorized ? <ProfilePage /> : null
  ) : (
    <Landing />
  )

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {page}
  </StrictMode>,
)
