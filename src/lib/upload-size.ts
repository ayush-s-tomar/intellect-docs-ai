export function exceedsUploadRequestLimit(
  contentLength: string | null,
  maxFileBytes: number,
  maxMultipartOverheadBytes: number
): boolean {
  if (contentLength === null) return false
  const declaredBytes = Number(contentLength)
  return Number.isSafeInteger(declaredBytes)
    && declaredBytes > maxFileBytes + maxMultipartOverheadBytes
}
