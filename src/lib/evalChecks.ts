import type { DeterministicCheck } from '@/lib/evalQuestions'

export type EvalCheckResult = 'PASS' | 'FAIL' | 'N/A'

const NOT_FOUND_PHRASES = [
  'not found in document',
  'not found in the document',
  'does not mention',
  "doesn't mention",
  'not mentioned',
  'no information',
  'does not contain',
  'not in the document',
]

export function runAnswerCheck(
  answer: string,
  check: DeterministicCheck | undefined,
  keywords: string[]
): EvalCheckResult {
  const lower = answer.toLowerCase()
  const outcomes: boolean[] = []
  if (keywords.length > 0) outcomes.push(keywords.some(keyword => lower.includes(keyword.toLowerCase())))
  if (check === 'contains_number') outcomes.push(/\d/.test(answer))
  if (check === 'not_found') outcomes.push(NOT_FOUND_PHRASES.some(phrase => lower.includes(phrase)))
  if (outcomes.length === 0) return 'N/A'
  return outcomes.every(Boolean) ? 'PASS' : 'FAIL'
}

// Validate only citations that follow the UI's explicit (Chunk N) convention.
// No citation is N/A rather than a pass: this checks range/syntax, not whether
// the answer is fully supported or cites every supporting sentence.
export function checkCitationRanges(answer: string, retrievedChunkCount: number): EvalCheckResult {
  const citationMatches = [...answer.matchAll(/\(\s*chunk\s+(\d+)\s*\)/gi)]
  if (citationMatches.length === 0) return 'N/A'
  if (retrievedChunkCount <= 0) return 'FAIL'
  const indices = citationMatches.map(match => Number(match[1]))
  return indices.every(index => Number.isInteger(index) && index >= 1 && index <= retrievedChunkCount)
    ? 'PASS'
    : 'FAIL'
}
