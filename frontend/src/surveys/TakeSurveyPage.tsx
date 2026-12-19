import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import {
  clearAuthToken,
  clearProfile,
  getProfile,
  type StoredProfile,
} from '../api/auth'
import {
  completeAssignment,
  getAssignmentQuestions,
  listMyAssignments,
  submitAssignmentAnswer,
  SurveyApiError,
  type AssignmentQuestionsDto,
  type QuestionType,
} from '../api/surveys'
import { roleLabels } from '../dashboard/dashboardUtils'
import { EmployeeSurveyShell } from './EmployeeSurveyShell'

interface TakeSurveyPageProps {
  assignmentId: string
}

type FillQuestion = AssignmentQuestionsDto['questions'][number]
type AnswerValue = string | number | number[]

function emptyAnswer(question: FillQuestion): AnswerValue {
  if (question.question_type === 'slider') return 3
  if (question.question_type === 'radio') return -1
  if (question.question_type === 'checkbox') return []
  return ''
}

function restoreAnswer(question: FillQuestion): AnswerValue {
  const existing = question.existing_answer

  if (!existing) {
    return emptyAnswer(question)
  }

  if (question.question_type === 'text') {
    return existing.text_value ?? ''
  }

  if (question.question_type === 'slider') {
    const value = existing.numeric_value
    if (typeof value !== 'number' || Number.isNaN(value)) {
      return 3
    }

    return value > 5 ? 1 + (Math.min(value, 100) / 100) * 4 : Math.min(5, Math.max(1, value))
  }

  if (question.question_type === 'radio') {
    return typeof existing.numeric_value === 'number' ? existing.numeric_value : -1
  }

  if (existing.text_value) {
    try {
      const parsed = JSON.parse(existing.text_value) as unknown
      if (Array.isArray(parsed)) {
        return parsed.filter((item): item is number => typeof item === 'number')
      }
    } catch {
      return []
    }
  }

  return []
}

function ScaleSlider({
  value,
  onChange,
}: {
  value: number
  onChange: (value: number) => void
}) {
  const trackRef = useRef<HTMLDivElement>(null)

  const setFromClientX = (clientX: number) => {
    const track = trackRef.current

    if (!track) {
      return
    }

    const rect = track.getBoundingClientRect()
    const pct = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    onChange(1 + pct * 4)
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    setFromClientX(event.clientX)
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) {
      return
    }

    setFromClientX(event.clientX)
  }

  const pct = `${((value - 1) / 4) * 100}%`

  return (
    <div className="survey-scale">
      <div
        ref={trackRef}
        className="survey-scale-track"
        role="slider"
        tabIndex={0}
        aria-valuemin={1}
        aria-valuemax={5}
        aria-valuenow={Math.round(value)}
        aria-label="Оценка от 1 до 5"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
            onChange(Math.min(5, value + 0.25))
          }

          if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
            onChange(Math.max(1, value - 0.25))
          }
        }}
      >
        <div className="survey-scale-rail" />
        <div className="survey-scale-fill" style={{ width: pct }} />
        <div className="survey-scale-thumb" style={{ left: pct }} />
      </div>
      <div className="survey-scale-labels">
        <span>1 · слабо</span>
        <strong>{Math.round(value)}</strong>
        <span>5 · сильно</span>
      </div>
    </div>
  )
}

function questionOptions(question: FillQuestion) {
  return Array.isArray(question.options_json) ? question.options_json : []
}

function toAnswerPayload(question: FillQuestion, value: AnswerValue | undefined) {
  const type: QuestionType = question.question_type

  if (type === 'text') {
    return {
      question_id: question.id,
      text_value: typeof value === 'string' ? value.trim() : '',
    }
  }

  if (type === 'slider') {
    return {
      question_id: question.id,
      numeric_value: typeof value === 'number' ? Math.round(value) : 3,
    }
  }

  if (type === 'radio') {
    return {
      question_id: question.id,
      numeric_value: typeof value === 'number' ? value : null,
    }
  }

  const selected = Array.isArray(value) ? value : []
  return {
    question_id: question.id,
    boolean_value: selected.length > 0,
    text_value: JSON.stringify(selected),
  }
}

export default function TakeSurveyPage({ assignmentId }: TakeSurveyPageProps) {
  const [profile] = useState<StoredProfile | null>(getProfile)
  const companyId = profile?.companyId ?? null
  const [survey, setSurvey] = useState<AssignmentQuestionsDto | null>(null)
  const questions = useMemo(() => {
    if (!survey) {
      return []
    }

    return [...survey.questions].sort(
      (left, right) => (left.order_index ?? 0) - (right.order_index ?? 0),
    )
  }, [survey])
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({})
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    document.title = survey
      ? `${survey.survey_title} — HR Analytics`
      : 'Опрос — HR Analytics'
  }, [survey])

  useEffect(() => {
    if (!companyId) {
      setIsLoading(false)
      setError('Не удалось определить компанию')
      return
    }

    let cancelled = false
    setIsLoading(true)

    getAssignmentQuestions(companyId, assignmentId)
      .then((data) => {
        if (cancelled) {
          return
        }

        setSurvey(data)
        setSent(data.status === 'completed')
        const next: Record<string, AnswerValue> = {}
        data.questions.forEach((question) => {
          next[question.id] = restoreAnswer(question)
        })
        setAnswers(next)
        setError('')
      })
      .catch(async (caught) => {
        if (cancelled) {
          return
        }

        try {
          const mine = await listMyAssignments(companyId)
          const current = mine.find((item) => item.id === assignmentId)

          if (current?.status === 'completed') {
            setSent(true)
            setSurvey({
              assignment_id: current.id,
              survey_id: current.survey_id,
              survey_title: current.survey_title,
              session_title: current.session_title,
              target_id: current.target_id,
              target_name: current.target_name,
              status: current.status,
              questions: [],
            })
            setError('')
            return
          }
        } catch {
          // Ниже покажем исходную ошибку загрузки вопросов.
        }

        setSurvey(null)
        setError(
          caught instanceof SurveyApiError
            ? caught.message
            : 'Не удалось загрузить опрос',
        )
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [assignmentId, companyId])

  const handleLogout = () => {
    clearAuthToken()
    clearProfile()
  }

  const toggleCheck = (questionId: string, optionIndex: number) => {
    setAnswers((current) => {
      const value = current[questionId]
      const list = Array.isArray(value) ? value : []
      return {
        ...current,
        [questionId]: list.includes(optionIndex)
          ? list.filter((item) => item !== optionIndex)
          : [...list, optionIndex],
      }
    })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!companyId) {
      setError('Не удалось определить компанию')
      return
    }

    const missing = questions.find((question) => {
      if (!question.is_required) return false
      const value = answers[question.id]

      if (question.question_type === 'text') {
        return typeof value !== 'string' || !value.trim()
      }

      if (question.question_type === 'radio') {
        return typeof value !== 'number' || value < 0
      }

      if (question.question_type === 'checkbox') {
        return !Array.isArray(value) || value.length === 0
      }

      return false
    })

    if (missing) {
      setError('Заполните обязательные вопросы')
      return
    }

    setIsSaving(true)
    setError('')

    try {
      for (const question of questions) {
        const payload = toAnswerPayload(question, answers[question.id])

        if (
          !question.is_required &&
          question.question_type === 'text' &&
          !payload.text_value
        ) {
          continue
        }

        if (
          !question.is_required &&
          question.question_type === 'radio' &&
          (payload.numeric_value == null || payload.numeric_value < 0)
        ) {
          continue
        }

        await submitAssignmentAnswer(companyId, assignmentId, payload)
      }

      await completeAssignment(companyId, assignmentId)
      setSent(true)
    } catch (caught) {
      setError(
        caught instanceof SurveyApiError
          ? caught.message
          : 'Не удалось отправить ответы',
      )
    } finally {
      setIsSaving(false)
    }
  }

  const filledCount = questions.filter((question) => {
    const value = answers[question.id]

    if (question.question_type === 'text') {
      return typeof value === 'string' && value.trim().length > 0
    }

    if (question.question_type === 'radio') {
      return typeof value === 'number' && value >= 0
    }

    if (question.question_type === 'checkbox') {
      return Array.isArray(value) && value.length > 0
    }

    return typeof value === 'number'
  }).length

  const progress = questions.length
    ? Math.round((filledCount / questions.length) * 100)
    : 0

  const title = survey?.survey_title || 'Опрос'
  const description = survey
    ? survey.target_name
      ? `Оцениваете ${survey.target_name}`
      : survey.survey_description || 'Ответьте на вопросы опроса.'
    : 'Назначение не найдено в этой компании.'

  return (
    <EmployeeSurveyShell
      userName={profile?.fullName || profile?.email || 'Пользователь'}
      companyName={profile?.companyName ?? ''}
      roleLabel={profile ? roleLabels[profile.role] ?? profile.role : 'Сотрудник'}
      title={title}
      description={description}
      active="take"
      onLogout={handleLogout}
    >
      <div className="survey-toolbar">
        <div>
          <h2>Прохождение опроса</h2>
          <p>
            {survey
              ? 'Заполните вопросы и отправьте ответы.'
              : 'Проверьте ссылку или вернитесь к списку опросников.'}
          </p>
        </div>
        <a className="dashboard-btn dashboard-btn--ghost" href="/my-surveys">
          <ArrowLeft size={15} />
          К моим опросам
        </a>
      </div>

      {isLoading ? <p className="survey-hint">Загрузка опроса…</p> : null}
      {error ? <p className="survey-error">{error}</p> : null}

      {!isLoading && !survey && !sent ? (
        <p className="survey-error">
          Назначение не найдено. Пройти можно только назначенный опрос.
        </p>
      ) : !isLoading && survey && questions.length === 0 && !sent ? (
        <p className="survey-error">
          В опроснике пока нет вопросов. Откройте его в конструкторе, чтобы
          подтянуть состав.
        </p>
      ) : sent ? (
        <div className="survey-empty">
          <strong>Ответы отправлены</strong>
          <p>
            Спасибо. Оценка «{title}» сохранена для вашей компании.
          </p>
          <a className="dashboard-btn" href="/my-surveys">
            К моим опросам
          </a>
        </div>
      ) : survey && questions.length > 0 ? (
        <form className="survey-editor" onSubmit={handleSubmit}>
          <div className="survey-take-progress">
            <div className="survey-take-bar" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p>
              {filledCount} из {questions.length} вопросов
            </p>
          </div>

          <div className="survey-question-list">
            {questions.map((question) => {
              const value = answers[question.id]
              const slider = typeof value === 'number' && value >= 1 ? value : 3
              const options = questionOptions(question)

              return (
                <div className="survey-question" key={question.id}>
                  <h3 className="survey-take-prompt">{question.question_text}</h3>

                  {question.question_type === 'text' && (
                    <div className="dashboard-field">
                      <textarea
                        id={question.id}
                        value={typeof value === 'string' ? value : ''}
                        onChange={(event) =>
                          setAnswers((current) => ({
                            ...current,
                            [question.id]: event.target.value,
                          }))
                        }
                        placeholder="Коротко, конкретный пример"
                      />
                    </div>
                  )}

                  {question.question_type === 'slider' && (
                    <ScaleSlider
                      value={slider}
                      onChange={(next) =>
                        setAnswers((current) => ({
                          ...current,
                          [question.id]: next,
                        }))
                      }
                    />
                  )}

                  {question.question_type === 'radio' && (
                    <div className="survey-choice-list">
                      {options.map((option, index) => {
                        const on = value === index
                        return (
                          <button
                            className={`survey-check${on ? ' is-on' : ''}`}
                            type="button"
                            key={`${question.id}-radio-${index}`}
                            onClick={() =>
                              setAnswers((current) => ({
                                ...current,
                                [question.id]: index,
                              }))
                            }
                          >
                            <span className="survey-mark survey-mark--radio">
                              {on ? <span className="survey-mark-dot" /> : null}
                            </span>
                            {option}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  {question.question_type === 'checkbox' && (
                    <div className="survey-choice-list">
                      {options.map((option, index) => {
                        const list = Array.isArray(value) ? value : []
                        const on = list.includes(index)
                        return (
                          <button
                            className={`survey-check${on ? ' is-on' : ''}`}
                            type="button"
                            key={`${question.id}-check-${index}`}
                            onClick={() => toggleCheck(question.id, index)}
                          >
                            <span className="survey-mark survey-mark--check">
                              {on ? <Check size={11} strokeWidth={3} /> : null}
                            </span>
                            {option}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="survey-editor-actions">
            <button className="dashboard-btn" type="submit" disabled={isSaving}>
              {isSaving ? 'Отправка…' : 'Отправить ответы'}
            </button>
          </div>
        </form>
      ) : null}
    </EmployeeSurveyShell>
  )
}
