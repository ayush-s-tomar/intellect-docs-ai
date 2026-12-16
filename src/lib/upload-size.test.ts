import { describe, expect, it } from 'vitest'
import { exceedsUploadRequestLimit } from './upload-size'

describe('exceedsUploadRequestLimit', () => {
  const fileLimit = 5 * 1024 * 1024
  const overhead = 64 * 1024

  it('allows a request at the file limit plus multipart overhead', () => {
    expect(exceedsUploadRequestLimit(String(fileLimit + overhead), fileLimit, overhead)).toBe(false)
  })

  it('rejects a declared body larger than the file limit plus overhead', () => {
    expect(exceedsUploadRequestLimit(String(fileLimit + overhead + 1), fileLimit, overhead)).toBe(true)
  })

  it('does not reject when the request has no declared content length', () => {
    expect(exceedsUploadRequestLimit(null, fileLimit, overhead)).toBe(false)
  })
})
