import { useMemo, useState } from 'react'
import type { SessionQuestionSummary } from '../api/surveys'
import { categoryLabel, formatSurveyDate, questionTypeLabel } from '../surveys/surveyUtils'

export interface SurveyResultCompetency {
  name: string
  score: number
}

export interface SurveyResultGroup {
  id?: string
  name: string
  score: number | null
  detail: string
}

export interface EvaluatedEmployeeDetail {
  id: string
  name: string
  department: string
  average: number | null
  completed: number
  total: number
  competencies: SurveyResultCompetency[]
  comments: Array<{ question: string; text: string }>
}

interface LastSurveyResultProps {
  title: string
  period: string
  statusLabel: string
  completed: boolean
  average: number | null
  maxScore?: number
  completionRate: number
  completedCount: number
  totalCount: number
  competencies: SurveyResultCompetency[]
  groupsTitle: string
  groups: SurveyResultGroup[]
  evaluated: SurveyResultGroup[]
  selectedTargetId: string
  selectedEmployee: EvaluatedEmployeeDetail | null
  onSelectTarget: (targetId: string) => void
  questions: SessionQuestionSummary[]
  targetName: (targetId: string | null) => string
}

function percent(value: number, max: number) {
  if (max <= 0) {
    return 0
  }

  return Math.round((value / max) * 100)
}

function formatScore(value: number | null) {
  return value == null ? '—' : value.toFixed(1)
}

export function LastSurveyResult({
  title,
  period,
  statusLabel,
  completed,
  average,
  maxScore = 5,
  completionRate,
  completedCount,
  totalCount,
  competencies,
  groupsTitle,
  groups,
  evaluated,
  selectedTargetId,
  selectedEmployee,
  onSelectTarget,
  questions,
  targetName,
}: LastSurveyResultProps) {
  const remaining = Math.max(totalCount - completedCount, 0)
  const [employeeQuery, setEmployeeQuery] = useState('')
  const visibleEvaluated = useMemo(() => {
    const query = employeeQuery.trim().toLowerCase()

    if (!query) {
      return evaluated
    }

    return evaluated.filter((item) =>
      `${item.name} ${item.detail}`.toLowerCase().includes(query),
    )
  }, [employeeQuery, evaluated])

  return (
    <section className="survey-result" aria-labelledby="survey-result-title">
      <div className="survey-result-head">
        <div>
          <p className="survey-result-kicker">Оценка сотрудников</p>
          <h2 id="survey-result-title">{title}</h2>
          <p className="survey-result-period">{period}</p>
        </div>
        <span
          className={
            completed
              ? 'dashboard-badge dashboard-badge--ok'
              : 'dashboard-badge dashboard-badge--pending'
          }
        >
          {statusLabel}
        </span>
      </div>

      <div className="survey-result-metrics">
        <div className="survey-result-metric survey-result-metric--main">
          <span>Средний балл</span>
          <strong>
            {formatScore(average)}
            <small> / {maxScore}</small>
          </strong>
        </div>
        <div className="survey-result-metric">
          <span>Прошли опрос</span>
          <strong>{Math.round(completionRate)}%</strong>
        </div>
        <div className="survey-result-metric">
          <span>Ответов</span>
          <strong>
            {completedCount}
            <small> / {totalCount}</small>
          </strong>
        </div>
        <div className="survey-result-metric">
          <span>Не прошли</span>
          <strong>{remaining}</strong>
        </div>
      </div>

      <div className="survey-result-grid">
        <div>
          <h3>Компетенции</h3>
          {competencies.length === 0 ? (
            <p className="survey-hint">Пока нет средних баллов по категориям.</p>
          ) : (
            <ul className="survey-result-bars">
              {competencies.map((item) => (
                <li key={item.name}>
                  <div className="survey-result-bar-meta">
                    <span>{item.name}</span>
                    <b>{item.score.toFixed(1)}</b>
                  </div>
                  <div className="survey-result-bar">
                    <span
                      style={{ width: `${percent(item.score, maxScore)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3>{groupsTitle}</h3>
          {groups.length === 0 ? (
            <p className="survey-hint">Пока нет оценок по сотрудникам.</p>
          ) : (
            <ul className="survey-result-depts">
              {groups.map((item) => (
                <li key={item.name}>
                  <div>
                    <span>{item.name}</span>
                    <small>{item.detail}</small>
                  </div>
                  <b>{formatScore(item.score)}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="survey-result-evaluated">
        <div className="survey-result-evaluated-head">
          <h3>Кого оценили</h3>
          {evaluated.length > 0 ? (
            <small>{evaluated.length}</small>
          ) : null}
        </div>
        {evaluated.length === 0 ? (
          <p className="survey-hint">Пока нет оценок сотрудников.</p>
        ) : (
          <>
            {evaluated.length > 6 ? (
              <input
                className="survey-result-search"
                type="search"
                value={employeeQuery}
                onChange={(event) => setEmployeeQuery(event.target.value)}
                placeholder="Найти сотрудника"
              />
            ) : null}
            {visibleEvaluated.length === 0 ? (
              <p className="survey-hint">Сотрудник не найден.</p>
            ) : (
              <ul className="survey-result-depts survey-result-people">
                {visibleEvaluated.map((item) => {
                  const targetId = item.id || item.name
                  const selected = targetId === selectedTargetId

                  return (
                    <li key={targetId}>
                      <button
                        type="button"
                        className={
                          selected
                            ? 'survey-result-person is-selected'
                            : 'survey-result-person'
                        }
                        onClick={() => onSelectTarget(targetId)}
                      >
                        <div>
                          <span>{item.name}</span>
                          <small>{item.detail}</small>
                        </div>
                        <b>{formatScore(item.score)}</b>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}
      </div>

      {selectedEmployee ? (
        <div className="survey-result-person-detail">
          <div className="survey-result-person-detail-head">
            <div>
              <h3>Результаты: {selectedEmployee.name}</h3>
              <p>
                {selectedEmployee.department
                  ? `${selectedEmployee.department} · `
                  : ''}
                {selectedEmployee.completed} из {selectedEmployee.total} оценок
              </p>
            </div>
            <strong>
              {formatScore(selectedEmployee.average)}
              <small> / {maxScore}</small>
            </strong>
          </div>

          <div>
            <h3>Компетенции сотрудника</h3>
            {selectedEmployee.competencies.length === 0 ? (
              <p className="survey-hint">Пока нет баллов по категориям.</p>
            ) : (
              <ul className="survey-result-bars">
                {selectedEmployee.competencies.map((item) => (
                  <li key={item.name}>
                    <div className="survey-result-bar-meta">
                      <span>{item.name}</span>
                      <b>{item.score.toFixed(1)}</b>
                    </div>
                    <div className="survey-result-bar">
                      <span
                        style={{ width: `${percent(item.score, maxScore)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selectedEmployee.comments.length > 0 ? (
            <ul className="survey-result-comments">
              {selectedEmployee.comments.map((comment, index) => (
                <li key={`${selectedEmployee.id}-comment-${index}`}>
                  <small>{comment.question}</small>
                  <p>{comment.text}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="survey-result-questions">
        <h3>Ответы по вопросам сессии</h3>
        <p className="survey-hint">
          Сводка по всем оценённым сотрудникам этой сессии.
        </p>
        {questions.length === 0 ? (
          <p className="survey-hint">Пока нет разбивки по вопросам.</p>
        ) : (
          questions.map((question) => (
            <article className="survey-result-question" key={question.question_id}>
              <div className="survey-result-question-head">
                <strong>{question.question_text}</strong>
                <small>
                  {questionTypeLabel(question.question_type || '')}
                  {question.category ? ` · ${categoryLabel(question.category)}` : ''}
                  {` · ${question.answered_count} отв.`}
                </small>
              </div>

              {question.question_type === 'slider' ? (
                <p className="survey-result-question-score">
                  Средняя оценка {formatScore(question.average_score)} / {maxScore}
                </p>
              ) : null}

              {question.question_type === 'radio' || question.question_type === 'checkbox' ? (
                question.options.length === 0 ? (
                  <p className="survey-hint">Варианты ответа не заданы.</p>
                ) : (
                  <ul className="survey-result-bars">
                    {question.options.map((option) => (
                      <li key={option.label}>
                        <div className="survey-result-bar-meta">
                          <span>{option.label}</span>
                          <b>
                            {option.count} · {Math.round(option.percent)}%
                          </b>
                        </div>
                        <div className="survey-result-bar">
                          <span style={{ width: `${Math.min(option.percent, 100)}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}

              {question.question_type === 'text' ? (
                question.comments.length === 0 ? (
                  <p className="survey-hint">Комментариев пока нет.</p>
                ) : (
                  <ul className="survey-result-comments">
                    {question.comments.map((comment, index) => (
                      <li key={`${question.question_id}-${index}`}>
                        <small>О сотруднике {targetName(comment.target_id)}</small>
                        <p>{comment.text}</p>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
            </article>
          ))
        )}
      </div>
    </section>
  )
}

const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

function parseResultDate(value: string) {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  return {
    day: date.getDate(),
    month: MONTHS_GENITIVE[date.getMonth()],
    year: date.getFullYear(),
  }
}

export function formatResultPeriod(
  startDate?: string | null,
  endDate?: string | null,
) {
  const start = startDate ? parseResultDate(startDate) : null
  const end = endDate ? parseResultDate(endDate) : null

  if (start && end) {
    if (start.month === end.month && start.year === end.year) {
      return `${start.day}-${end.day} ${end.month} ${end.year}`
    }

    if (start.year === end.year) {
      return `${start.day} ${start.month} – ${end.day} ${end.month} ${end.year}`
    }

    return `${start.day} ${start.month} ${start.year} – ${end.day} ${end.month} ${end.year}`
  }

  if (end) {
    return `до ${end.day} ${end.month} ${end.year}`
  }

  if (start) {
    return `${start.day} ${start.month} ${start.year}`
  }

  return startDate || endDate
    ? formatSurveyDate(startDate || endDate || '')
    : 'Срок не указан'
}

export function competencyRows(categoryAverages: Record<string, number>) {
  return Object.entries(categoryAverages)
    .map(([category, score]) => ({
      name: categoryLabel(category),
      score,
    }))
    .sort((left, right) => right.score - left.score)
}
