'use client'

export type ToastItem = {
  id: number
  message: string
  type: 'success' | 'error' | 'warning'
}

const toastStyles: Record<ToastItem['type'], string> = {
  success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
  error: 'bg-red-500/10 border-red-500/30 text-red-400',
  warning: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
}

export default function ToastViewport({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
}) {
  return (
    <div aria-live="polite" className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full">
      {toasts.map(toast => (
        <div key={toast.id} role="status" className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-xs tracking-wide transition-all ${toastStyles[toast.type]}`}>
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => onDismiss(toast.id)}
            className="opacity-60 hover:opacity-100 text-sm leading-none flex-shrink-0 mt-0.5"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
