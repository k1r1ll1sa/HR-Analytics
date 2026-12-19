import { useEffect, useMemo, useState } from 'react'
import {
  clearAuthToken,
  clearProfile,
  getProfile,
  type StoredProfile,
} from '../api/auth'
import { listCompanyEmployees } from '../api/employees'
import {
  calculateSessionResults,
  getSessionStatistics,
  getTargetStatistics,
  listCompanySessions,
  listSessionAssignments,
  listSurveys,
  SurveyApiError,
  updateSurveySession,
  type TargetStatisticsDto,
  type SessionQuestionSummary,
  type SessionStatisticsDto,
  type SurveyAssignmentDto,
  type SurveyDto,
  type SurveySessionDto,
} from '../api/surveys'
import { roleLabels } from './dashboardUtils'
import { SurveyShell } from '../surveys/SurveyShell'
import {
  competencyRows,
  formatResultPeriod,
  LastSurveyResult,
  type EvaluatedEmployeeDetail,
} from './LastSurveyResult'

interface PersonInfo {
  name: string
  departments: string[]
}

function sessionStatusLabel(status: string) {
  if (status === 'completed') {
    return 'Завершён'
  }

  if (status === 'active') {
    return 'Активна'
  }

  return 'Неактивна'
}

export default function SurveyResultsPage() {
  const [profile] = useState<StoredProfile | null>(getProfile)
  const companyId = profile?.companyId ?? null
  const [sessions, setSessions] = useState<SurveySessionDto[]>([])
  const [surveys, setSurveys] = useState<SurveyDto[]>([])
  const [sessionId, setSessionId] = useState('')
  const [stats, setStats] = useState<SessionStatisticsDto | null>(null)
  const [assignments, setAssignments] = useState<SurveyAssignmentDto[]>([])
  const [targetStats, setTargetStats] = useState<Map<string, TargetStatisticsDto>>(
    new Map(),
  )
  const [selectedTargetId, setSelectedTargetId] = useState('')
  const [people, setPeople] = useState<Map<string, PersonInfo>>(new Map())
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isCalculating, setIsCalculating] = useState(false)
  const [isSessionsLoading, setIsSessionsLoading] = useState(true)

  const selected = sessions.find((item) => item.id === sessionId) ?? null
  const surveyTitle =
    surveys.find((item) => item.id === selected?.survey_id)?.title ??
    selected?.title ??
    'Опросник'

  useEffect(() => {
    document.title = 'Результаты опроса — HR Analytics'
  }, [])

  useEffect(() => {
    if (!companyId) {
      setIsSessionsLoading(false)
      setError('Не удалось определить компанию')
      return
    }

    let cancelled = false
    setIsSessionsLoading(true)

    Promise.all([
      listCompanySessions(companyId),
      listSurveys(companyId),
      listCompanyEmployees(companyId),
    ])
      .then(([sessionItems, surveyItems, employees]) => {
        if (cancelled) {
          return
        }

        setSessions(sessionItems)
        setSurveys(surveyItems)
        setSessionId((current) => current || sessionItems[0]?.id || '')
        setPeople(
          new Map(
            employees.map((item) => [
              item.employeeId,
              {
                name: item.fullName || item.email,
                departments: item.departmentNames,
              },
            ]),
          ),
        )
        setError('')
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
      .finally(() => {
        if (!cancelled) {
          setIsSessionsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId])

  useEffect(() => {
    if (!companyId || !sessionId) {
      setStats(null)
      setAssignments([])
      return
    }

    let cancelled = false
    setIsLoading(true)
    setError('')
    setHint('')
    setTargetStats(new Map())

    Promise.all([
      getSessionStatistics(companyId, sessionId),
      listSessionAssignments(companyId, sessionId),
    ])
      .then(([data, sessionAssignments]) => {
        if (cancelled) {
          return
        }

        setStats(data)
        setAssignments(sessionAssignments)
      })
      .catch((caught) => {
        if (cancelled) {
          return
        }

        setStats(null)
        setAssignments([])
        setTargetStats(new Map())
        setSelectedTargetId('')
        const message =
          caught instanceof SurveyApiError
            ? caught.message
            : 'Не удалось загрузить результаты'

        if (message.includes('не рассчитаны')) {
          setHint(
            'Результаты ещё не рассчитаны. Завершите сессию и запустите расчёт.',
          )
          return
        }

        setError(message)
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId, sessionId])

  const groups = useMemo(() => {
    if (!stats) {
      return { title: 'По сотрудникам', items: [], evaluated: [] }
    }

    const departmentMap = new Map<
      string,
      { scores: number[]; completed: number; total: number }
    >()
    const employeeItems = stats.results.map((item) => {
      const person = people.get(item.target_id)
      const department = person?.departments[0]

      if (department) {
        const current = departmentMap.get(department) ?? {
          scores: [],
          completed: 0,
          total: 0,
        }
        if (item.average_score != null) {
          current.scores.push(item.average_score)
        }
        departmentMap.set(department, current)
      }

      const employeeAssignments = assignments.filter(
        (assignment) => assignment.target_id === item.target_id,
      )
      const completed = employeeAssignments.filter(
        (assignment) => assignment.status === 'completed',
      ).length
      const total = employeeAssignments.length || item.completed_respondents
      const percent = total > 0 ? Math.round((completed / total) * 100) : 0

      return {
        id: item.target_id,
        name: person?.name || 'Сотрудник',
        score: item.average_score,
        detail: `${department ? `${department} · ` : ''}${percent}% ответили`,
      }
    })

    for (const assignment of assignments) {
      const department = people.get(assignment.target_id)?.departments[0]

      if (!department) {
        continue
      }

      const current = departmentMap.get(department) ?? {
        scores: [],
        completed: 0,
        total: 0,
      }
      current.total += 1
      if (assignment.status === 'completed') {
        current.completed += 1
      }
      departmentMap.set(department, current)
    }

    if (departmentMap.size > 0) {
      return {
        title: 'По отделам',
        evaluated: [...employeeItems].sort(
          (left, right) => (right.score ?? 0) - (left.score ?? 0),
        ),
        items: [...departmentMap.entries()]
          .map(([name, value]) => ({
            name,
            score:
              value.scores.length > 0
                ? value.scores.reduce((sum, score) => sum + score, 0) /
                  value.scores.length
                : null,
            detail: `${
              value.total > 0
                ? Math.round((value.completed / value.total) * 100)
                : 0
            }% ответили`,
          }))
          .sort((left, right) => (right.score ?? 0) - (left.score ?? 0)),
      }
    }

    return {
      title: 'По отделам',
      items: [],
      evaluated: [...employeeItems].sort(
        (left, right) => (right.score ?? 0) - (left.score ?? 0),
      ),
    }
  }, [assignments, people, stats])

  const evaluatedDetails = useMemo(() => {
    if (!stats) {
      return [] as EvaluatedEmployeeDetail[]
    }

    return stats.results.map((item) => {
      const person = people.get(item.target_id)
      const employeeAssignments = assignments.filter(
        (assignment) => assignment.target_id === item.target_id,
      )
      const completed = employeeAssignments.filter(
        (assignment) => assignment.status === 'completed',
      ).length
      const total = employeeAssignments.length || item.completed_respondents
      const target = targetStats.get(item.target_id)
      const sessionRow = target?.results_by_session.find(
        (row) => row.session_id === sessionId,
      )
      const comments = (stats.question_summaries ?? []).flatMap((question) =>
        question.comments
          .filter((comment) => comment.target_id === item.target_id)
          .map((comment) => ({
            question: question.question_text,
            text: comment.text,
          })),
      )

      return {
        id: item.target_id,
        name: person?.name || 'Сотрудник',
        department: person?.departments[0] ?? '',
        average: sessionRow?.average_score ?? item.average_score,
        completed: sessionRow?.completed_respondents ?? completed,
        total: sessionRow?.total_respondents ?? total,
        competencies: competencyRows(
          sessionRow?.category_scores ?? target?.category_averages ?? {},
        ),
        comments,
      }
    })
  }, [assignments, people, sessionId, stats, targetStats])

  const selectedEmployee =
    evaluatedDetails.find((item) => item.id === selectedTargetId) ??
    evaluatedDetails[0] ??
    null

  useEffect(() => {
    if (evaluatedDetails.length === 0) {
      setSelectedTargetId('')
      return
    }

    setSelectedTargetId((current) =>
      evaluatedDetails.some((item) => item.id === current)
        ? current
        : evaluatedDetails[0].id,
    )
  }, [evaluatedDetails])

  useEffect(() => {
    if (!companyId || !sessionId || !selectedTargetId) {
      return
    }

    if (targetStats.has(selectedTargetId)) {
      return
    }

    let cancelled = false

    getTargetStatistics(companyId, selectedTargetId, sessionId)
      .then((data) => {
        if (!cancelled) {
          setTargetStats((current) => {
            const next = new Map(current)
            next.set(data.target_id, data)
            return next
          })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTargetStats((current) => {
            const next = new Map(current)
            next.set(selectedTargetId, {
              target_id: selectedTargetId,
              total_sessions: 0,
              overall_average_score: null,
              category_averages: {},
              results_by_session: [],
            })
            return next
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId, selectedTargetId, sessionId, targetStats])

  const handleLogout = () => {
    clearAuthToken()
    clearProfile()
  }

  const handleCalculate = async () => {
    if (!companyId || !selected) {
      return
    }

    setIsCalculating(true)
    setError('')
    setHint('')

    try {
      let session = selected

      if (session.status !== 'completed') {
        session = await updateSurveySession(companyId, session.id, {
          status: 'completed',
        })
        setSessions((current) =>
          current.map((item) => (item.id === session.id ? session : item)),
        )
      }

      const calculated = await calculateSessionResults(companyId, session.id)

      if (calculated.results_count === 0) {
        setStats(null)
        setHint(
          'Сессия завершена, но пока нет пройденных оценок для расчёта.',
        )
        return
      }

      const [nextStats, nextAssignments] = await Promise.all([
        getSessionStatistics(companyId, session.id),
        listSessionAssignments(companyId, session.id),
      ])
      setStats(nextStats)
      setAssignments(nextAssignments)
      setTargetStats(new Map())
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : 'Не удалось рассчитать результаты',
      )
    } finally {
      setIsCalculating(false)
    }
  }

  return (
    <SurveyShell
      userName={profile?.fullName || profile?.email || 'Пользователь'}
      companyName={profile?.companyName ?? ''}
      roleLabel={profile ? roleLabels[profile.role] ?? profile.role : '—'}
      title="Результаты"
      description="Итоги оценки сотрудников: баллы, компетенции и ответы коллег."
      active="results"
      onLogout={handleLogout}
    >
      {sessions.length > 1 ? (
        <div className="dashboard-field" style={{ marginBottom: 16 }}>
          <label htmlFor="result_session">Сессия</label>
          <select
            id="result_session"
            value={sessionId}
            onChange={(event) => setSessionId(event.target.value)}
          >
            {sessions.map((session) => (
              <option key={session.id} value={session.id}>
                {session.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {error ? <p className="survey-error">{error}</p> : null}
      {isSessionsLoading || isLoading ? (
        <p className="survey-hint">Загрузка результатов…</p>
      ) : null}

      {!companyId ? (
        <p className="survey-error">Не удалось определить компанию</p>
      ) : !isSessionsLoading && sessions.length === 0 ? (
        <p className="survey-hint">
          Сначала создайте сессию в разделе «Назначения», затем здесь появятся
          результаты прохождения.
        </p>
      ) : stats && selected ? (
        <LastSurveyResult
          key={sessionId}
          title={surveyTitle}
          period={formatResultPeriod(selected.start_date, selected.end_date)}
          statusLabel={sessionStatusLabel(stats.session_status)}
          completed={stats.session_status === 'completed'}
          average={stats.session_average_score}
          completionRate={stats.completion_rate_percent}
          completedCount={stats.completed_assignments}
          totalCount={stats.total_assignments}
          competencies={competencyRows(stats.category_averages ?? {})}
          groupsTitle={groups.title}
          groups={groups.items}
          evaluated={groups.evaluated}
          selectedTargetId={selectedEmployee?.id ?? ''}
          selectedEmployee={selectedEmployee}
          onSelectTarget={setSelectedTargetId}
          questions={(stats.question_summaries ?? []) as SessionQuestionSummary[]}
          targetName={(targetId) =>
            (targetId && people.get(targetId)?.name) || 'сотрудник'
          }
        />
      ) : !isSessionsLoading && !isLoading ? (
        <div className="survey-result-empty">
          <p className="survey-hint">
            {hint || 'Результаты этой сессии ещё не рассчитаны.'}
          </p>
          <button
            type="button"
            className="dashboard-btn"
            disabled={!selected || isCalculating}
            onClick={() => {
              void handleCalculate()
            }}
          >
            {isCalculating ? 'Считаем…' : 'Рассчитать результаты'}
          </button>
        </div>
      ) : null}
    </SurveyShell>
  )
}
