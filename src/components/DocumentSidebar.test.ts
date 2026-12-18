import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import DocumentSidebar from './DocumentSidebar'

function renderSidebar(sessionReady: boolean, sessionError = false, sessionErrorMessage = ''): string {
  return renderToStaticMarkup(React.createElement(DocumentSidebar, {
    sidebarOpen: false,
    documents: [],
    documentsError: false,
    selectedDocIds: [],
    uploading: false,
    uploadProgress: '',
    isGuest: true,
    sessionReady,
    sessionError,
    sessionErrorMessage,
    onClose: vi.fn(),
    onUpload: vi.fn(),
    onTrySample: vi.fn(),
    onRetrySession: vi.fn(),
    onRetryDocuments: vi.fn(),
    onClearAll: vi.fn(async () => true),
    onToggleDocSelection: vi.fn(),
    onDeleteDocument: vi.fn(async () => true),
    onRenameDocument: vi.fn(async () => true),
  }))
}

describe('DocumentSidebar workspace readiness', () => {
  it('keeps uploads and sample disabled while the guest session initializes', () => {
    const html = renderSidebar(false)
    const sampleButton = html.match(/<button([^>]*)>Preparing workspace…<\/button>/)
    const uploadInput = html.match(/<input[^>]*type="file"[^>]*>/)

    expect(sampleButton).not.toBeNull()
    expect(sampleButton?.[1]).toContain('disabled=""')
    expect(uploadInput?.[0]).toContain('disabled=""')
  })

  it('shows retry controls after session initialization fails without enabling upload', () => {
    const html = renderSidebar(false, true, 'Could not reach the session service. Check your connection.')
    const retryButton = html.match(/<button([^>]*)>Retry workspace setup<\/button>/)
    const uploadInput = html.match(/<input[^>]*type="file"[^>]*>/)

    expect(html).toContain('Couldn’t start your private workspace.')
    expect(html).toContain('Could not reach the session service. Check your connection.')
    expect(retryButton).not.toBeNull()
    expect(retryButton?.[1]).not.toContain('disabled=""')
    expect(uploadInput?.[0]).toContain('disabled=""')
  })

  it('enables upload and the sample action after the guest session is ready', () => {
    const html = renderSidebar(true)
    const sampleButton = html.match(/<button([^>]*)>Try the sample<\/button>/)
    const uploadInput = html.match(/<input[^>]*type="file"[^>]*>/)

    expect(sampleButton).not.toBeNull()
    expect(sampleButton?.[1]).not.toContain('disabled=""')
    expect(uploadInput?.[0]).not.toContain('disabled=""')
  })
})
