import { getAuthToken } from './auth'

const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

export type QuestionType = 'slider' | 'checkbox' | 'text' | 'radio'

export type SurveyCategory =
  | 'leadership'
  | 'hard_skills'
  | 'communication'
  | 'soft_skills'
  | 'other'

export interface SurveyQuestionPayload {
  question_text: string
  question_type: QuestionType
  order_index?: number | null
  is_required?: boolean
  category?: string | null
  options_json?: string[] | null
}

export interface SurveyCreatePayload {
  title: string
  description?: string | null
  category?: SurveyCategory | null
  questions: SurveyQuestionPayload[]
}

export interface SurveyUpdatePayload {
  title?: string
  description?: string | null
  category?: SurveyCategory | null
  is_active?: boolean
}

export interface SurveyQuestionDto {
  id: string
  survey_id: string
  question_text: string
  question_type: QuestionType
  order_index: number | null
  is_required: boolean
  category?: string | null
  options_json: string[] | null
}

export interface SurveyDto {
  id: string
  company_id: string
  title: string
  description: string | null
  category: string | null
  is_active: boolean
  created_by: string
  created_at: string
  updated_at: string
  questions: SurveyQuestionDto[]
}

export class SurveyApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SurveyApiError'
  }
}

function authHeaders() {
  const token = getAuthToken()

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

async function surveyFetch(url: string, init: RequestInit) {
  try {
    return await fetch(url, init)
  } catch {
    throw new SurveyApiError(
      'Не удалось связаться с сервером. Запустите бэкенд на http://127.0.0.1:8000.',
    )
  }
}

async function readError(response: Response) {
  const result = await response.json().catch(() => null)
  const detail = result?.detail

  if (typeof detail === 'string') {
    return detail
  }

  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item?.msg === 'string') {
          return item.msg
        }

        if (typeof item === 'string') {
          return item
        }

        return ''
      })
      .filter(Boolean)

    if (messages.length > 0) {
      return messages.join('. ')
    }
  }

  if (response.status === 401) {
    return 'Нужно войти в аккаунт'
  }

  if (response.status === 403) {
    return 'Недостаточно прав для управления опросниками'
  }

  if (response.status === 404) {
    return 'Опросник не найден'
  }

  if (response.status >= 500) {
    return 'Сервер недоступен. Проверьте, что бэкенд запущен на порту 8000.'
  }

  return 'Не удалось выполнить запрос к опросникам'
}

function surveysUrl(companyId: string) {
  return `${API_BASE_URL}/api/v1/companies/${companyId}/surveys/`
}

function surveyUrl(companyId: string, surveyId: string) {
  return `${API_BASE_URL}/api/v1/companies/${companyId}/surveys/${surveyId}`
}

export async function createSurvey(
  companyId: string,
  payload: SurveyCreatePayload,
): Promise<SurveyDto> {
  const response = await surveyFetch(surveysUrl(companyId), {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SurveyDto
}

export async function listSurveys(companyId: string): Promise<SurveyDto[]> {
  const response = await surveyFetch(surveysUrl(companyId), {
    headers: authHeaders(),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  const payload = (await response.json()) as unknown
  return Array.isArray(payload) ? (payload as SurveyDto[]) : []
}

export async function getSurvey(
  companyId: string,
  surveyId: string,
): Promise<SurveyDto> {
  const response = await surveyFetch(surveyUrl(companyId, surveyId), {
    headers: authHeaders(),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SurveyDto
}

export async function updateSurvey(
  companyId: string,
  surveyId: string,
  payload: SurveyUpdatePayload,
): Promise<SurveyDto> {
  const response = await surveyFetch(surveyUrl(companyId, surveyId), {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })

  if (response.ok) {
    const dto = (await response.json()) as SurveyDto

    if (Array.isArray(dto.questions)) {
      return dto
    }

    return getSurvey(companyId, surveyId)
  }

  if (response.status >= 500) {
    try {
      return await getSurvey(companyId, surveyId)
    } catch {
      throw new SurveyApiError(await readError(response))
    }
  }

  throw new SurveyApiError(await readError(response))
}

export async function deleteSurvey(companyId: string, surveyId: string) {
  const response = await surveyFetch(surveyUrl(companyId, surveyId), {
    method: 'DELETE',
    headers: authHeaders(),
  })

  if (!response.ok && response.status !== 204) {
    throw new SurveyApiError(await readError(response))
  }
}

export type SessionStatus = 'draft' | 'active' | 'completed'

export interface SurveySessionDto {
  id: string
  survey_id: string
  company_id: string
  title: string
  start_date: string | null
  end_date: string | null
  status: SessionStatus
  created_by: string | null
  created_at: string | null
}

export interface SurveyAssignmentDto {
  id: string
  session_id: string
  respondent_id: string
  target_id: string
  status: string
  completed_at?: string | null
}

export async function listCompanySessions(
  companyId: string,
): Promise<SurveySessionDto[]> {
  const response = await surveyFetch(`${surveysUrl(companyId)}sessions`, {
    headers: authHeaders(),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  const payload = (await response.json()) as unknown
  return Array.isArray(payload) ? (payload as SurveySessionDto[]) : []
}

export async function listSurveySessions(
  companyId: string,
  surveyId: string,
): Promise<SurveySessionDto[]> {
  const response = await surveyFetch(`${surveyUrl(companyId, surveyId)}/sessions`, {
    headers: authHeaders(),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  const payload = (await response.json()) as unknown
  return Array.isArray(payload) ? (payload as SurveySessionDto[]) : []
}

export async function listSessionAssignments(
  companyId: string,
  sessionId: string,
): Promise<SurveyAssignmentDto[]> {
  const response = await surveyFetch(
    `${surveysUrl(companyId)}sessions/${sessionId}/assignments`,
    { headers: authHeaders() },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  const payload = (await response.json()) as unknown
  return Array.isArray(payload) ? (payload as SurveyAssignmentDto[]) : []
}

export async function createSurveySession(
  companyId: string,
  surveyId: string,
  payload: {
    title: string
    start_date?: string | null
    end_date?: string | null
    status?: SessionStatus
  },
): Promise<SurveySessionDto> {
  const response = await surveyFetch(`${surveyUrl(companyId, surveyId)}/sessions`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      survey_id: surveyId,
      ...payload,
    }),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SurveySessionDto
}

export async function createSessionAssignment(
  companyId: string,
  sessionId: string,
  payload: {
    respondent_id: string
    target_id: string
  },
): Promise<SurveyAssignmentDto> {
  const response = await surveyFetch(
    `${surveysUrl(companyId)}sessions/${sessionId}/assignments`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SurveyAssignmentDto
}

export async function createBulkAssignments(
  companyId: string,
  surveyId: string,
  sessionId: string,
  payload: {
    department_ids: string[]
    exclude_employee_ids?: string[]
  },
): Promise<{
  message: string
  total_employees: number
  assignments_created: number
}> {
  const response = await surveyFetch(
    `${surveyUrl(companyId, surveyId)}/sessions/${sessionId}/bulk-assignments`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as {
    message: string
    total_employees: number
    assignments_created: number
  }
}

export interface MyAssignmentDto {
  id: string
  session_id: string
  survey_id: string
  target_id: string
  status: string
  session_title: string
  session_status: SessionStatus
  survey_title: string
  target_name?: string | null
  question_count?: number
  start_date?: string | null
  end_date?: string | null
  completed_at?: string | null
}

export interface AssignmentQuestionsDto {
  assignment_id: string
  survey_id: string
  survey_title: string
  survey_description?: string | null
  session_title: string
  target_id: string
  target_name?: string | null
  status: string
  questions: Array<{
    id: string
    question_text: string
    question_type: QuestionType
    order_index: number | null
    is_required: boolean
    options_json: string[] | null
    existing_answer?: {
      numeric_value?: number | null
      text_value?: string | null
      boolean_value?: boolean | null
    } | null
  }>
}

export async function getAssignmentQuestions(
  companyId: string,
  assignmentId: string,
): Promise<AssignmentQuestionsDto> {
  const response = await surveyFetch(
    `${API_BASE_URL}/api/v1/companies/${companyId}/assignments/${assignmentId}/questions`,
    { headers: authHeaders() },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as AssignmentQuestionsDto
}

export async function submitAssignmentAnswer(
  companyId: string,
  assignmentId: string,
  payload: {
    question_id: string
    numeric_value?: number | null
    text_value?: string | null
    boolean_value?: boolean | null
  },
) {
  const response = await surveyFetch(
    `${API_BASE_URL}/api/v1/companies/${companyId}/assignments/${assignmentId}/answers`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }
}

export async function completeAssignment(
  companyId: string,
  assignmentId: string,
) {
  const response = await surveyFetch(
    `${API_BASE_URL}/api/v1/companies/${companyId}/assignments/${assignmentId}/complete`,
    {
      method: 'POST',
      headers: authHeaders(),
    },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }
}

export async function listMyAssignments(
  companyId: string,
): Promise<MyAssignmentDto[]> {
  const response = await surveyFetch(
    `${API_BASE_URL}/api/v1/companies/${companyId}/me/assignments`,
    { headers: authHeaders() },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  const payload = (await response.json()) as unknown

  return Array.isArray(payload) ? (payload as MyAssignmentDto[]) : []
}

function sessionsUrl(companyId: string, sessionId: string) {
  return `${surveysUrl(companyId)}sessions/${sessionId}`
}

function analyticsUrl(companyId: string) {
  return `${surveysUrl(companyId)}analytics`
}

export async function updateSurveySession(
  companyId: string,
  sessionId: string,
  payload: {
    status?: SessionStatus
  },
): Promise<SurveySessionDto> {
  const response = await surveyFetch(sessionsUrl(companyId, sessionId), {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SurveySessionDto
}

export async function deleteSurveySession(companyId: string, sessionId: string) {
  const response = await surveyFetch(sessionsUrl(companyId, sessionId), {
    method: 'DELETE',
    headers: authHeaders(),
  })

  if (!response.ok && response.status !== 204) {
    throw new SurveyApiError(await readError(response))
  }
}

export interface SessionResultRow {
  target_id: string
  average_score: number | null
  completed_respondents: number
  is_anonymous_safe: boolean
}

export interface SessionQuestionOption {
  label: string
  count: number
  percent: number
}

export interface SessionQuestionComment {
  target_id: string | null
  text: string
}

export interface SessionQuestionSummary {
  question_id: string
  question_text: string
  question_type: QuestionType | null
  category?: string | null
  order_index: number | null
  answered_count: number
  average_score: number | null
  options: SessionQuestionOption[]
  comments: SessionQuestionComment[]
}

export interface SessionStatisticsDto {
  session_id: string
  session_title: string
  session_status: string
  total_targets_evaluated: number
  session_average_score: number | null
  total_assignments: number
  completed_assignments: number
  completion_rate_percent: number
  category_averages: Record<string, number>
  results: SessionResultRow[]
  question_summaries?: SessionQuestionSummary[]
}

export interface CalculateResultsDto {
  message: string
  results_count: number
  results: Array<{
    target_id: string
    average_score: number | null
    completed_respondents: number
    is_anonymous_safe: boolean
  }>
}

export interface TargetSessionResultDto {
  session_id: string
  average_score: number | null
  completed_respondents: number
  total_respondents: number
  is_anonymous_safe: boolean
  category_scores: Record<string, number> | null
  calculated_at?: string | null
}

export interface TargetStatisticsDto {
  target_id: string
  total_sessions: number
  overall_average_score: number | null
  category_averages: Record<string, number>
  results_by_session: TargetSessionResultDto[]
}

export async function getTargetStatistics(
  companyId: string,
  targetId: string,
  sessionId?: string,
): Promise<TargetStatisticsDto> {
  const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : ''
  const response = await surveyFetch(
    `${analyticsUrl(companyId)}/targets/${targetId}${query}`,
    { headers: authHeaders() },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as TargetStatisticsDto
}

export async function getSessionStatistics(
  companyId: string,
  sessionId: string,
): Promise<SessionStatisticsDto> {
  const response = await surveyFetch(
    `${analyticsUrl(companyId)}/sessions/${sessionId}`,
    { headers: authHeaders() },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as SessionStatisticsDto
}

export async function calculateSessionResults(
  companyId: string,
  sessionId: string,
): Promise<CalculateResultsDto> {
  const response = await surveyFetch(
    `${analyticsUrl(companyId)}/sessions/${sessionId}/calculate`,
    {
      method: 'POST',
      headers: authHeaders(),
    },
  )

  if (!response.ok) {
    throw new SurveyApiError(await readError(response))
  }

  return (await response.json()) as CalculateResultsDto
}
