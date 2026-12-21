export function isBroadDocumentQuestion(question: string): boolean {
  const normalized = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return [
    /\bwhat (is|does) this (document|file|text) (about|cover)\b/,
    /\b(summarize|summarise|summary|overview|main topic|key points|big picture)\b/,
    /\b(document|file) (overview|summary)\b/,
  ].some(pattern => pattern.test(normalized))
}
