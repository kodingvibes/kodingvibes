'use client'

import { useCallback, useEffect, useState } from 'react'
import { AlertCircle, Check, X } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { registerFeedbackHost, type ConfirmRequest, type ToastMessage } from '@/lib/feedback'

const TOAST_DURATION = 6000
const MAX_TOASTS = 3

/** Avisos y confirmaciones de toda la app. Se usa desde src/lib/feedback.ts. */
export function Feedback() {
  const [toasts, setToasts] = useState<ToastMessage[]>([])
  const [request, setRequest] = useState<ConfirmRequest | null>(null)

  useEffect(() => {
    registerFeedbackHost({
      toast: (toast) => setToasts((current) => [...current, toast].slice(-MAX_TOASTS)),
      confirm: setRequest,
    })
    return () => registerFeedbackHost(null)
  }, [])

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const answer = (confirmed: boolean) => {
    request?.resolve(confirmed)
    setRequest(null)
  }

  return (
    <>
      <div
        role="region"
        aria-label="Avisos"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-4 z-[250] flex flex-col items-center gap-2 sm:left-auto sm:right-6 sm:top-auto sm:bottom-6 sm:items-end"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>

      {request && (
        <Dialog title={request.message} onClose={() => answer(false)}>
          <div className="mt-6 flex justify-end gap-2">
            <button onClick={() => answer(false)} className="btn btn-outline">
              Cancelar
            </button>
            <button onClick={() => answer(true)} className="btn btn-danger">
              {request.confirmLabel}
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}

function Toast({ toast, onDismiss }: { toast: ToastMessage; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => onDismiss(toast.id), TOAST_DURATION)
    return () => clearTimeout(timer)
  }, [paused, toast.id, onDismiss])

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl bg-foreground py-3 pl-4 pr-2 text-sm text-background shadow-2xl"
    >
      {toast.kind === 'error' ? (
        <AlertCircle className="mt-0.5 h-5 w-5 flex-shrink-0" aria-hidden />
      ) : (
        <Check className="mt-0.5 h-5 w-5 flex-shrink-0" aria-hidden />
      )}
      <p className="flex-1 py-0.5">{toast.message}</p>
      <button
        onClick={() => onDismiss(toast.id)}
        aria-label="Cerrar aviso"
        className="rounded-md p-1.5 opacity-70 transition-opacity hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
