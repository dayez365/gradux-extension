import type { AppStub } from './api'

function tokenize(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean))
}

function jaccard(a: Set<string>, b: Set<string>): number {
  const intersection = [...a].filter((t) => b.has(t)).length
  const union = new Set([...a, ...b]).size
  return union === 0 ? 0 : intersection / union
}

export interface DuplicateMatch extends AppStub {
  similarity: number
}

export function findDuplicates(
  apps: AppStub[],
  company: string,
  role: string,
  threshold = 0.45
): DuplicateMatch[] {
  const cTokens = tokenize(company)
  const rTokens = tokenize(role)
  return apps
    .map((a) => ({
      ...a,
      similarity: jaccard(cTokens, tokenize(a.company_name)) * 0.6 + jaccard(rTokens, tokenize(a.role_title)) * 0.4,
    }))
    .filter((a) => a.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 3)
}
