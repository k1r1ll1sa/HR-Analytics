import { useEffect, useState } from 'react'
import { ClipboardList } from 'lucide-react'
import {
  clearAuthToken,
  clearProfile,
  getProfile,
  type StoredProfile,
} from '../api/auth'
import {
  listMyAssignments,
  SurveyApiError,
  type MyAssignmentDto,
} from '../api/surveys'
import { roleLabels } from '../dashboard/dashboardUtils'
import { EmployeeSurveyShell } from './EmployeeSurveyShell'
import { formatResultPeriod } from '../dashboard/LastSurveyResult'

function questionsLabel(count: number) {
  if (count === 1) {
    return '1 вопрос'
  }

  if (count > 1 && count < 5) {
    return `${count} вопроса`
  }

  return `${count} вопросов`
}

function canTakeAssignment(item: MyAssignmentDto) {
  return item.status !== 'completed' && item.session_status === 'active'
}

export default function MySurveysPage() {
  const [profile] = useState<StoredProfile | null>(getProfile)
  const companyId = profile?.companyId ?? null
  const [assignments, setAssignments] = useState<MyAssignmentDto[]>([])
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    document.title = 'Мои опросы — HR Analytics'
  }, [])

  useEffect(() => {
    if (!companyId) {
      setIsLoading(false)
      setError('Не удалось определить компанию')
      return
    }

    let cancelled = false
    setIsLoading(true)

    listMyAssignments(companyId)
      .then((items) => {
        if (!cancelled) {
          setAssignments(items)
          setError('')
        }
      })
      .catch((caught) => {
        if (!cancelled) {
          setAssignments([])
          setError(
            caught instanceof SurveyApiError
              ? caught.message
              : 'Не удалось загрузить назначения',
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId])

  const handleLogout = () => {
    clearAuthToken()
    clearProfile()
  }

  const pendingCount = assignments.filter(canTakeAssignment).length

  return (
    <EmployeeSurveyShell
      userName={profile?.fullName || profile?.email || 'Пользователь'}
      companyName={profile?.companyName ?? ''}
      roleLabel={profile ? roleLabels[profile.role] ?? profile.role : 'Сотрудник'}
      title="Мои опросы"
      description="Назначенные опросы 360° из базы компании."
      active="list"
      onLogout={handleLogout}
    >
      <div className="survey-toolbar">
        <div>
          <h2>Назначенные опросы</h2>
          <p>
            {!companyId
              ? 'Не удалось определить компанию'
              : pendingCount > 0
                ? `${pendingCount} ${
                    pendingCount === 1
                      ? 'опрос ждёт'
                      : pendingCount < 5
                        ? 'опроса ждут'
                        : 'опросов ждут'
                  } ответа`
                : assignments.length > 0
                  ? 'Все доступные опросы пройдены'
                  : 'Сейчас нет назначенных опросов'}
          </p>
        </div>
      </div>

      {error ? <p className="survey-error">{error}</p> : null}
      {isLoading ? <p className="survey-hint">Загрузка опросов…</p> : null}

      {!isLoading && assignments.length === 0 ? (
        <div className="survey-empty">
          <div className="survey-empty-icon" aria-hidden="true">
            <ClipboardList size={24} />
          </div>
          <strong>Пока нет назначений</strong>
          <p>
            Когда владелец или HR назначит вам опрос, он появится здесь.
          </p>
        </div>
      ) : (
        <div className="survey-grid">
          {assignments.map((item) => {
            const submitted = item.status === 'completed'
            const available = canTakeAssignment(item)

            return (
              <article className="survey-card survey-card--employee" key={item.id}>
                <div className="survey-card-top">
                  <div>
                    <h3 className="survey-card-title">{item.survey_title}</h3>
                    {item.target_name ? (
                      <p className="survey-card-copy">
                        Оцениваете {item.target_name}
                      </p>
                    ) : null}
                    <div className="survey-card-meta">
                      {typeof item.question_count === 'number' ? (
                        <span className="survey-chip">
                          {questionsLabel(item.question_count)}
                        </span>
                      ) : null}
                      {item.end_date || item.start_date ? (
                        <span className="survey-chip">
                          {formatResultPeriod(item.start_date, item.end_date)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div className="survey-card-actions">
                  {submitted ? (
                    <button
                      className="dashboard-btn dashboard-btn--ghost"
                      type="button"
                      disabled
                    >
                      Ответы отправлены
                    </button>
                  ) : available ? (
                    <a className="dashboard-btn" href={`/my-surveys/${item.id}`}>
                      Пройти
                    </a>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </EmployeeSurveyShell>
  )
}
