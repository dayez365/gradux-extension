// Switch to http://localhost:3000 for local dev
const BASE = 'https://gradux.app'

export class ProRequiredError extends Error {
  constructor() { super('pro_required') }
}

export class SessionExpiredError extends Error {
  constructor() { super('session_expired') }
}

async function apiFetch<T = unknown>(token: string, path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options.headers,
    },
  })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401) throw new SessionExpiredError()
  if (res.status === 402) throw new ProRequiredError()
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `HTTP ${res.status}`)
  return data as T
}

export interface ExtractedJob {
  company_name: string | null
  role_title: string | null
  location: string | null
  salary_range: string | null
  application_deadline: string | null
  application_deadline_status: string | null
  job_description: string | null
  company_logo_url: string | null
}

export interface AppStub {
  id: string
  company_name: string
  role_title: string
  created_at: string
}

export function extractJob(token: string, url: string): Promise<ExtractedJob> {
  return apiFetch(token, '/api/extract-url', { method: 'POST', body: JSON.stringify({ url }) })
}

export function listApplications(token: string): Promise<AppStub[]> {
  return apiFetch(token, '/api/extension/applications')
}

export function createApplication(token: string, data: Partial<ExtractedJob> & { job_url?: string }): Promise<{ id: string; company_name: string; role_title: string }> {
  return apiFetch(token, '/api/extension/applications', { method: 'POST', body: JSON.stringify(data) })
}

export interface AssessmentStub {
  id: string
  title: string
  assessment_type: string
  created_at: string
}

export function listAssessments(token: string): Promise<AssessmentStub[]> {
  return apiFetch(token, '/api/extension/assessments')
}

export function saveScreenshot(token: string, data: {
  screenshot: string
  assessment_id?: string
  assessment_title?: string
  display_name?: string
}): Promise<{ id: string; assessment_id: string }> {
  return apiFetch(token, '/api/extension/screenshot', { method: 'POST', body: JSON.stringify(data) })
}

export function createStarEntry(token: string, data: {
  title: string
  situation: string
  task?: string
  action?: string
  result?: string
}): Promise<{ id: string; title: string }> {
  return apiFetch(token, '/api/extension/star', { method: 'POST', body: JSON.stringify(data) })
}

export interface CompanyIntelResult {
  section: 'project' | 'talking_point' | 'note'
  title: string | null
  content: string
  detail: string | null
  category: string
  note_type: 'research' | 'news' | 'interview'
  source_url: string
}

export function extractCompanyIntel(token: string, url: string, title?: string): Promise<CompanyIntelResult> {
  return apiFetch(token, '/api/extension/company-intel', { method: 'POST', body: JSON.stringify({ url, title }) })
}

export function saveCompanyIntel(token: string, data: {
  application_id: string
  section: string
  content: string
  title?: string | null
  detail?: string | null
  category?: string
  note_type?: string
  source_url: string
}): Promise<{ success: boolean; company_name: string; application_id: string }> {
  return apiFetch(token, '/api/extension/company-intel/save', { method: 'POST', body: JSON.stringify(data) })
}
