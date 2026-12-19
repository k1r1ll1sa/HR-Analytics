import { getAuthToken } from './auth'

const API_BASE_URL = import.meta.env.VITE_API_URL ?? ''

export interface CompanyEmployee {
  employeeId: string
  fullName: string
  email: string
  departmentIds: string[]
  departmentNames: string[]
}

function authHeaders() {
  const token = getAuthToken()

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function record(value: unknown) {
  if (!value || typeof value !== 'object') {
    return null
  }

  return value as Record<string, unknown>
}

function textList(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[]
  }

  return value
    .map((item) => {
      if (typeof item === 'string') {
        return item
      }

      const row = record(item)
      return text(row?.id) || text(row?.name)
    })
    .filter(Boolean)
}

function toEmployee(value: unknown): CompanyEmployee | null {
  const item = record(value)

  if (!item) {
    return null
  }

  const user = record(item.user)
  const employeeId =
    text(item.employee_id) || text(item.id) || text(item.employeeId)
  const fullName =
    text(item.full_name) ||
    text(user?.full_name) ||
    text(item.fullName)
  const email = text(item.email) || text(user?.email)
  const departmentIds = [
    ...textList(item.department_ids),
    ...textList(item.departments).filter((value) =>
      /^[0-9a-f-]{36}$/i.test(value),
    ),
    text(item.department_id),
  ].filter(Boolean)
  const departmentNames = [
    ...textList(item.department_names),
    ...textList(item.departments).filter(
      (value) => !/^[0-9a-f-]{36}$/i.test(value),
    ),
    text(item.department_name),
  ].filter(Boolean)

  if (!employeeId) {
    return null
  }

  return {
    employeeId,
    fullName: fullName || email,
    email,
    departmentIds: [...new Set(departmentIds)],
    departmentNames: [...new Set(departmentNames)],
  }
}

export async function listCompanyEmployees(
  companyId: string,
): Promise<CompanyEmployee[]> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/api/v1/companies/${companyId}/employees/`,
      { headers: authHeaders() },
    )

    if (!response.ok) {
      return []
    }

    const payload = (await response.json()) as unknown
    const rows = Array.isArray(payload)
      ? payload
      : Array.isArray(record(payload)?.employees)
        ? (record(payload)?.employees as unknown[])
        : []

    return rows
      .map(toEmployee)
      .filter((item): item is CompanyEmployee => item !== null)
  } catch {
    return []
  }
}

export function employeeName(
  employees: CompanyEmployee[],
  employeeId: string,
  fallback = '',
) {
  const match = employees.find((item) => item.employeeId === employeeId)
  return match?.fullName || fallback
}

export function looksLikeUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  )
}

export function employeesInDepartment(
  employees: CompanyEmployee[],
  departmentId: string,
  departmentName: string,
) {
  const name = departmentName.trim().toLowerCase()

  return employees.filter((item) => {
    if (item.departmentIds.includes(departmentId)) {
      return true
    }

    return item.departmentNames.some(
      (value) => value.trim().toLowerCase() === name,
    )
  })
}

export function resolveEmployeeName(
  employees: CompanyEmployee[],
  employeeId: string,
  options: {
    storedName?: string | null
    selfEmployeeId?: string | null
    selfFullName?: string | null
  } = {},
) {
  const fromList = employeeName(employees, employeeId)

  if (fromList) {
    return fromList
  }

  if (
    options.selfEmployeeId &&
    options.selfEmployeeId === employeeId &&
    options.selfFullName
  ) {
    return options.selfFullName
  }

  const stored = options.storedName?.trim() ?? ''

  if (stored && !looksLikeUuid(stored)) {
    return stored
  }

  return ''
}
