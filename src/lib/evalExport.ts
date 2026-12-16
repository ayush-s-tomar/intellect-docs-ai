export interface EvaluationExportRow {
  topic: string
  question: string
  answer: string
  score: number | null
  reason: string
  avgSimilarity: number
  chunksRetrieved: number
  check: string
  citationCheck: string
}

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export function toEvaluationCsv(rows: readonly EvaluationExportRow[]): string {
  const headers = ['topic', 'question', 'answer', 'llm_judge_score', 'llm_judge_reason', 'average_similarity_percent', 'chunks_retrieved', 'deterministic_answer_check', 'deterministic_citation_check']
  const lines = [headers, ...rows.map(row => [
    row.topic,
    row.question,
    row.answer,
    row.score,
    row.reason,
    row.avgSimilarity,
    row.chunksRetrieved,
    row.check,
    row.citationCheck,
  ])]
  return lines.map(line => line.map(csvCell).join(',')).join('\r\n')
}
