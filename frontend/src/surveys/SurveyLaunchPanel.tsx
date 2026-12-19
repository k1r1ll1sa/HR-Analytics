import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Plus, Send, Trash2 } from 'lucide-react'
import {
  employeesInDepartment,
  listCompanyEmployees,
  resolveEmployeeName,
  type CompanyEmployee,
} from '../api/employees'
import { getDepartments, type DepartmentDto } from '../api/departments'
import {
  createSessionAssignment,
  createSurveySession,
  deleteSurveySession,
  listSessionAssignments,
  listSurveySessions,
  SurveyApiError,
  updateSurveySession,
  type SessionStatus,
  type SurveyAssignmentDto,
  type SurveySessionDto,
} from '../api/surveys'
import { formatSurveyDate } from './surveyUtils'

interface SurveyLaunchPanelProps {
  companyId: string
  surveyId: string
  surveyTitle: string
}

const sessionStatusLabel: Record<SessionStatus, string> = {
  draft: 'Неактивна',
  active: 'Активна',
  completed: 'Завершена',
}

function pad(value: number) {
  return String(value).padStart(2, '0')
}

function toDateTimeLocal(value?: string | null) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromDateTimeLocal(value: string) {
  if (!value) {
    return null
  }

  return value.length === 16 ? `${value}:00` : value
}

function defaultEndLocal() {
  const date = new Date()
  date.setDate(date.getDate() + 14)
  date.setHours(23, 59, 0, 0)
  return toDateTimeLocal(date.toISOString())
}

function isSessionOpen(session: SurveySessionDto) {
  if (session.status !== 'active') {
    return false
  }

  const now = Date.now()
  const end = session.end_date ? new Date(session.end_date).getTime() : null

  if (end && end < now) {
    return false
  }

  return true
}

async function loadCompanyPeople(companyId: string): Promise<CompanyEmployee[]> {
  const listed = await listCompanyEmployees(companyId)
  return listed.filter((item) => item.fullName.trim())
}

function employeeLabel(employees: CompanyEmployee[], employeeId: string) {
  return resolveEmployeeName(employees, employeeId) || 'Сотрудник'
}

export function SurveyLaunchPanel({
  companyId,
  surveyId,
  surveyTitle,
}: SurveyLaunchPanelProps) {
  const [sessions, setSessions] = useState<SurveySessionDto[]>([])
  const [assignments, setAssignments] = useState<SurveyAssignmentDto[]>([])
  const [employees, setEmployees] = useState<CompanyEmployee[]>([])
  const [departments, setDepartments] = useState<DepartmentDto[]>([])
  const [selectedSessionId, setSelectedSessionId] = useState('')
  const [sessionTitle, setSessionTitle] = useState(`${surveyTitle} · сессия`)
  const [endDate, setEndDate] = useState(defaultEndLocal)
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('active')
  const [departmentId, setDepartmentId] = useState('')
  const [targetId, setTargetId] = useState('')
  const [isSessionFormOpen, setIsSessionFormOpen] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [isSavingSession, setIsSavingSession] = useState(false)
  const [isSavingAssignment, setIsSavingAssignment] = useState(false)
  const [busySessionId, setBusySessionId] = useState('')

  const selectedSession = useMemo(
    () => sessions.find((item) => item.id === selectedSessionId) ?? null,
    [selectedSessionId, sessions],
  )

  const sessionAssignments = assignments.filter(
    (item) => item.session_id === selectedSessionId,
  )

  const selectedDepartmentName =
    departments.find((item) => item.id === departmentId)?.name ?? ''

  const targetOptions = useMemo(() => {
    const members = employeesInDepartment(
      employees,
      departmentId,
      selectedDepartmentName,
    )
    const hasDepartmentInfo = employees.some(
      (item) => item.departmentIds.length > 0 || item.departmentNames.length > 0,
    )

    if (members.length > 0 || hasDepartmentInfo) {
      return members
        .filter((item) => item.fullName.trim())
        .sort((left, right) => left.fullName.localeCompare(right.fullName, 'ru'))
    }

    const ids = new Set<string>()

    for (const item of sessionAssignments) {
      ids.add(item.target_id)
      ids.add(item.respondent_id)
    }

    return [...ids]
      .map((employeeId) => {
        const fullName = resolveEmployeeName(employees, employeeId)

        return {
          employeeId,
          fullName,
          email: '',
          departmentIds: [] as string[],
          departmentNames: [] as string[],
        }
      })
      .filter((item) => item.fullName)
      .sort((left, right) => left.fullName.localeCompare(right.fullName, 'ru'))
  }, [
    departmentId,
    employees,
    selectedDepartmentName,
    sessionAssignments,
  ])

  const visibleAssignments = targetId
    ? sessionAssignments.filter((item) => item.target_id === targetId)
    : sessionAssignments

  useEffect(() => {
    let cancelled = false

    getDepartments(companyId)
      .then((items) => {
        if (cancelled) {
          return
        }

        setDepartments(items)
        setDepartmentId((current) => current || items[0]?.id || '')
      })
      .catch(() => {
        if (!cancelled) {
          setDepartments([])
        }
      })

    loadCompanyPeople(companyId).then((people) => {
      if (!cancelled) {
        setEmployees(people)
      }
    })

    listSurveySessions(companyId, surveyId)
      .then((items) => {
        if (cancelled) {
          return
        }

        setSessions(items)
        setSelectedSessionId((current) => current || items[0]?.id || '')
      })
      .catch((caught) => {
        if (!cancelled) {
          setSessions([])
          setError(
            caught instanceof SurveyApiError
              ? caught.message
              : 'Не удалось загрузить сессии',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId, surveyId])

  useEffect(() => {
    if (!selectedSessionId) {
      setAssignments([])
      return
    }

    let cancelled = false

    listSessionAssignments(companyId, selectedSessionId)
      .then((items) => {
        if (!cancelled) {
          setAssignments(items)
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

    return () => {
      cancelled = true
    }
  }, [companyId, selectedSessionId])

  useEffect(() => {
    if (!targetId) {
      return
    }

    if (!targetOptions.some((item) => item.employeeId === targetId)) {
      setTargetId('')
    }
  }, [targetId, targetOptions])

  const persistSessions = (next: SurveySessionDto[]) => {
    setSessions(next)
  }

  const handleCreateSession = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    const title = sessionTitle.trim()

    if (!title) {
      setError('Введите название сессии')
      return
    }

    setIsSavingSession(true)
    setError('')
    setSuccess('')

    try {
      const created = await createSurveySession(companyId, surveyId, {
        title,
        end_date: fromDateTimeLocal(endDate),
        status: sessionStatus,
      })
      const next = [created, ...sessions]
      persistSessions(next)
      setSelectedSessionId(created.id)
      setIsSessionFormOpen(false)
      setSessionTitle(`${surveyTitle} · сессия`)
      setEndDate(defaultEndLocal())
      setSessionStatus('active')
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : 'Не удалось создать сессию',
      )
    } finally {
      setIsSavingSession(false)
    }
  }

  const handleCompleteSession = async (session: SurveySessionDto) => {
    setBusySessionId(session.id)
    setError('')
    setSuccess('')

    try {
      const updated = await updateSurveySession(companyId, session.id, {
        status: 'completed',
      })
      persistSessions(
        sessions.map((item) => (item.id === updated.id ? updated : item)),
      )
      setSuccess(`Сессия «${updated.title}» завершена`)
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : 'Не удалось завершить сессию',
      )
    } finally {
      setBusySessionId('')
    }
  }

  const handleDeleteSession = async (session: SurveySessionDto) => {
    const confirmed = window.confirm(
      `Удалить сессию «${session.title}»? Назначения и ответы этой сессии тоже будут удалены.`,
    )

    if (!confirmed) {
      return
    }

    setBusySessionId(session.id)
    setError('')
    setSuccess('')

    try {
      await deleteSurveySession(companyId, session.id)
      const nextSessions = sessions.filter((item) => item.id !== session.id)
      persistSessions(nextSessions)
      setAssignments((current) =>
        current.filter((item) => item.session_id !== session.id),
      )
      setSelectedSessionId((current) =>
        current === session.id ? nextSessions[0]?.id ?? '' : current,
      )
      setSuccess(`Сессия «${session.title}» удалена`)
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : 'Не удалось удалить сессию',
      )
    } finally {
      setBusySessionId('')
    }
  }

  const handleAssign = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!selectedSession) {
      setError('Сначала создайте сессию')
      return
    }

    if (!departmentId) {
      setError('Выберите отдел')
      return
    }

    setIsSavingAssignment(true)
    setError('')
    setSuccess('')

    try {
      const departmentName = selectedDepartmentName || 'отдел'
      const people = await loadCompanyPeople(companyId)
      setEmployees(people)
      const members = employeesInDepartment(
        people,
        departmentId,
        departmentName,
      )

      if (members.length < 2 && !targetId) {
        throw new SurveyApiError(
          'В отделе должно быть минимум два сотрудника с известными профилями',
        )
      }

      if (targetId && !members.some((item) => item.employeeId === targetId)) {
        throw new SurveyApiError('Выбранный сотрудник не входит в этот отдел')
      }

      const targets = targetId
        ? members.filter((item) => item.employeeId === targetId)
        : members
      const existing = new Set(
        assignments
          .filter((item) => item.session_id === selectedSession.id)
          .map((item) => `${item.respondent_id}:${item.target_id}`),
      )
      const created: SurveyAssignmentDto[] = []

      for (const respondent of members) {
        for (const target of targets) {
          if (respondent.employeeId === target.employeeId) {
            continue
          }

          const pairKey = `${respondent.employeeId}:${target.employeeId}`

          if (existing.has(pairKey)) {
            continue
          }

          const assignment = await createSessionAssignment(
            companyId,
            selectedSession.id,
            {
              respondent_id: respondent.employeeId,
              target_id: target.employeeId,
            },
          )
          existing.add(pairKey)
          created.push(assignment)
        }
      }

      if (created.length === 0) {
        throw new SurveyApiError('Новых назначений для выбранных сотрудников нет')
      }

      setAssignments(await listSessionAssignments(companyId, selectedSession.id))
      const targetName = targetId
        ? employeeLabel(people, targetId)
        : ''
      setSuccess(
        targetName && targetName !== 'Сотрудник'
          ? `Создано ${created.length} назначений для отдела «${departmentName}». Кого оценивают: «${targetName}».`
          : `Создано ${created.length} назначений для отдела «${departmentName}»`,
      )
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : 'Не удалось отправить опрос',
      )
    } finally {
      setIsSavingAssignment(false)
    }
  }

  return (
    <section className="survey-section survey-launch">
      <div className="survey-section-head">
        <div>
          <h3>Сессии и назначения</h3>
          <p>
            Сессия задаёт срок опроса. Назначение привязывает, кто оценивает и
            кого.
          </p>
        </div>
        <button
          type="button"
          className="dashboard-btn"
          onClick={() => {
            setIsSessionFormOpen((value) => !value)
            setError('')
          }}
        >
          <Plus size={16} />
          Создать сессию
        </button>
      </div>

      {error ? <p className="survey-error">{error}</p> : null}
      {success ? <p className="survey-success">{success}</p> : null}

      {isSessionFormOpen && (
        <form className="dashboard-form" onSubmit={handleCreateSession} noValidate>
          <div className="dashboard-form-row">
            <div className="dashboard-field">
              <label htmlFor="session_title">Название сессии</label>
              <input
                id="session_title"
                value={sessionTitle}
                onChange={(event) => setSessionTitle(event.target.value)}
              />
            </div>
            <div className="dashboard-field">
              <label htmlFor="session_end">Актуален до</label>
              <input
                id="session_end"
                type="datetime-local"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </div>
          </div>
          <div className="dashboard-form-row">
            <div className="dashboard-field">
              <label htmlFor="session_status">Статус</label>
              <select
                id="session_status"
                value={sessionStatus}
                onChange={(event) =>
                  setSessionStatus(event.target.value as SessionStatus)
                }
              >
                <option value="active">Активна — можно проходить</option>
                <option value="draft">Неактивна — прохождение закрыто</option>
              </select>
            </div>
          </div>
          <div className="dashboard-form-actions">
            <button className="dashboard-btn" type="submit" disabled={isSavingSession}>
              Сохранить сессию
            </button>
            <button
              className="dashboard-btn dashboard-btn--ghost"
              type="button"
              onClick={() => setIsSessionFormOpen(false)}
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {sessions.length === 0 ? (
        <p className="survey-hint">Сессий ещё нет. Создайте сессию, затем отправьте опрос.</p>
      ) : (
        <div className="dashboard-table-wrap">
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>Сессия</th>
                <th>Создана</th>
                <th>Актуален до</th>
                <th>Статус</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => (
                <tr
                  key={session.id}
                  className={
                    session.id === selectedSessionId
                      ? 'survey-launch-row is-selected'
                      : 'survey-launch-row'
                  }
                  onClick={() => setSelectedSessionId(session.id)}
                >
                  <td>{session.title}</td>
                  <td>{formatSurveyDate(session.created_at ?? '')}</td>
                  <td>{formatSurveyDate(session.end_date ?? '')}</td>
                  <td>
                    <span
                      className={
                        isSessionOpen(session)
                          ? 'dashboard-badge dashboard-badge--ok'
                          : 'dashboard-badge dashboard-badge--pending'
                      }
                    >
                      {isSessionOpen(session)
                        ? 'Активна'
                        : sessionStatusLabel[session.status]}
                    </span>
                  </td>
                  <td>
                    <div className="survey-session-actions">
                      {session.status !== 'completed' ? (
                        <button
                          type="button"
                          className="dashboard-btn dashboard-btn--ghost"
                          disabled={busySessionId === session.id}
                          onClick={(event) => {
                            event.stopPropagation()
                            void handleCompleteSession(session)
                          }}
                        >
                          Завершить
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="dashboard-icon-btn"
                        aria-label={`Удалить сессию ${session.title}`}
                        disabled={busySessionId === session.id}
                        onClick={(event) => {
                          event.stopPropagation()
                          void handleDeleteSession(session)
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="survey-section-head">
        <div>
          <h3>Отправить отделу</h3>
          <p>
            Для выбранного отдела создаются все пары: каждый оценивает каждого,
            кроме себя. Кого оценивают, можно выбрать по имени.
          </p>
        </div>
      </div>

      <form className="dashboard-assign" onSubmit={handleAssign}>
        <div className="dashboard-field">
          <label htmlFor="department_id">Отдел</label>
          <select
            id="department_id"
            value={departmentId}
            onChange={(event) => {
              setDepartmentId(event.target.value)
              setTargetId('')
            }}
          >
            {departments.length === 0 ? (
              <option value="">Сначала добавьте отдел в структуре</option>
            ) : (
              departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))
            )}
          </select>
        </div>
        <div className="dashboard-field">
          <label htmlFor="target_id">Кого оценивают</label>
          <select
            id="target_id"
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
          >
            <option value="">Все сотрудники</option>
            {targetOptions.map((employee) => (
              <option key={employee.employeeId} value={employee.employeeId}>
                {employee.fullName}
              </option>
            ))}
          </select>
        </div>
        <button
          className="dashboard-btn"
          type="submit"
          disabled={!selectedSessionId || isSavingAssignment || !departmentId}
        >
          <Send size={15} />
          Отправить опрос
        </button>
      </form>

      <div className="dashboard-table-wrap">
        <table className="dashboard-table">
          <thead>
            <tr>
              <th>Кто оценивает</th>
              <th>Кого оценивают</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {visibleAssignments.length === 0 ? (
              <tr>
                <td colSpan={3}>
                  {sessionAssignments.length === 0
                    ? 'Назначений в этой сессии пока нет'
                    : 'Для выбранного сотрудника назначений пока нет'}
                </td>
              </tr>
            ) : (
              visibleAssignments.map((item) => (
                <tr key={item.id}>
                  <td>
                    {employeeLabel(employees, item.respondent_id)}
                  </td>
                  <td>
                    {employeeLabel(employees, item.target_id)}
                  </td>
                  <td>
                    <span className="dashboard-badge dashboard-badge--pending">
                      {item.status === 'completed' ? 'Пройдено' : 'Назначено'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
