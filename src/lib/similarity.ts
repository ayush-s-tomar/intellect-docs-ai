export function lowMatchLabel(similarity: number | null | undefined): 'low match' | null {
  return typeof similarity === 'number'
    && Number.isFinite(similarity)
    && similarity >= 0
    && similarity < 20
    ? 'low match'
    : null
}
