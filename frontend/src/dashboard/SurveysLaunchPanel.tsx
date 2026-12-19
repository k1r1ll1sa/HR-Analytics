import { useEffect, useState } from 'react'
import { listSurveys, SurveyApiError, type SurveyDto } from '../api/surveys'
import { SurveyLaunchPanel } from '../surveys/SurveyLaunchPanel'

interface SurveysLaunchPanelProps {
  companyId: string | null
}

export function SurveysLaunchPanel({ companyId }: SurveysLaunchPanelProps) {
  const querySurvey = new URLSearchParams(window.location.search).get('survey')
  const [surveys, setSurveys] = useState<SurveyDto[]>([])
  const [surveyId, setSurveyId] = useState(querySurvey || '')
  const [error, setError] = useState('')
  const selected = surveys.find((item) => item.id === surveyId) ?? null

  useEffect(() => {
    if (!companyId) {
      return
    }

    let cancelled = false

    listSurveys(companyId)
      .then((items) => {
        if (cancelled) {
          return
        }

        setSurveys(items)
        setSurveyId((current) => {
          if (querySurvey && items.some((item) => item.id === querySurvey)) {
            return querySurvey
          }

          if (current && items.some((item) => item.id === current)) {
            return current
          }

          return items[0]?.id || ''
        })
        setError('')
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(
            caught instanceof SurveyApiError
              ? caught.message
              : 'Не удалось загрузить опросники',
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [companyId, querySurvey])

  return (
    <>
      <div className="dashboard-panel-head">
        <div>
          <h2 id="panel-title">Сессии и назначения опросов</h2>
          <p>
            Создайте сессию опроса, затем отправьте его сотрудникам. Пока
            сессия неактивна, пройти опрос нельзя.
          </p>
        </div>
        <button
          type="button"
          className="dashboard-btn dashboard-btn--ghost"
          onClick={() => {
            window.location.assign(
              selected ? `/surveys/${selected.id}` : '/surveys/new',
            )
          }}
        >
          К конструктору
        </button>
      </div>

      {error ? <p className="survey-error">{error}</p> : null}

      {surveys.length === 0 ? (
        <p className="survey-hint">
          Сначала создайте опросник в разделе «Опросники», затем вернитесь сюда,
          чтобы запустить сессию и назначить респондентов.
        </p>
      ) : (
        <div className="dashboard-field" style={{ marginBottom: 16 }}>
          <label htmlFor="launch_survey">Опросник</label>
          <select
            id="launch_survey"
            value={surveyId}
            onChange={(event) => setSurveyId(event.target.value)}
          >
            {surveys.map((survey) => (
              <option key={survey.id} value={survey.id}>
                {survey.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {companyId && selected ? (
        <SurveyLaunchPanel
          key={selected.id}
          companyId={companyId}
          surveyId={selected.id}
          surveyTitle={selected.title}
        />
      ) : !companyId ? (
        <p className="survey-error">Не удалось определить компанию</p>
      ) : null}
    </>
  )
}
