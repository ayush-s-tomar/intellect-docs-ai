export interface CitedSource {
  content: string
  document_name?: string | null
}

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')

export function createCitationCopy(answer: string, sources: readonly CitedSource[]) {
  const linkedAnswer = answer.replace(/\bChunk (\d+)\b/g, (_match, rawNumber: string) => {
    const number = Number(rawNumber)
    return number > 0 && number <= sources.length ? `[Chunk ${number}]` : `Chunk ${number}`
  })
  const sourceText = sources.length
    ? `\n\nSources\n${sources.map((source, index) => {
        const documentLabel = source.document_name ? ` · ${source.document_name}` : ''
        return `\n[Chunk ${index + 1}]${documentLabel}\n${source.content}`
      }).join('\n')}`
    : ''
  const plainText = `${linkedAnswer}${sourceText}`

  const answerHtml = escapeHtml(answer).replace(/\bChunk (\d+)\b/g, (_match, rawNumber: string) => {
    const number = Number(rawNumber)
    return number > 0 && number <= sources.length
      ? `<a href="#source-${number}">Chunk ${number}</a>`
      : `Chunk ${number}`
  }).replace(/\n/g, '<br>')
  const sourcesHtml = sources.length
    ? `<h3>Sources</h3>${sources.map((source, index) => {
        const documentLabel = source.document_name
          ? ` <span>${escapeHtml(source.document_name)}</span>`
          : ''
        return `<p id="source-${index + 1}"><strong>Chunk ${index + 1}</strong>${documentLabel}</p><blockquote>${escapeHtml(source.content)}</blockquote>`
      }).join('')}`
    : ''

  return { plainText, html: `<div>${answerHtml}${sourcesHtml}</div>` }
}
