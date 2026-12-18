import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import DocumentSidebar from './DocumentSidebar'

function renderSidebar(sessionReady: boolean): string {
  return renderToStaticMarkup(React.createElement(DocumentSidebar, {
    sidebarOpen: false,
    documents: [],
    documentsError: false,
    selectedDocIds: [],
    uploading: false,
    uploadProgress: '',
    isGuest: true,
    sessionReady,
    onClose: vi.fn(),
    onUpload: vi.fn(),
    onTrySample: vi.fn(),
    onRetryDocuments: vi.fn(),
    onClearAll: vi.fn(async () => true),
    onToggleDocSelection: vi.fn(),
    onDeleteDocument: vi.fn(async () => true),
    onRenameDocument: vi.fn(async () => true),
  }))
}

describe('DocumentSidebar sample action', () => {
  it('stays disabled with a clear loading label until the guest session is ready', () => {
    const html = renderSidebar(false)
    const button = html.match(/<button([^>]*)>Preparing workspace…<\/button>/)

    expect(button).not.toBeNull()
    expect(button?.[1]).toContain('disabled=""')
  })

  it('enables the sample action after the guest session is ready', () => {
    const html = renderSidebar(true)
    const button = html.match(/<button([^>]*)>Try the sample<\/button>/)

    expect(button).not.toBeNull()
    expect(button?.[1]).not.toContain('disabled=""')
  })
})
