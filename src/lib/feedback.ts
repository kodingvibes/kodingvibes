export type ToastKind = 'error' | 'success'
export type ToastMessage = { id: number; kind: ToastKind; message: string }
export type ConfirmRequest = {
  message: string
  confirmLabel: string
  resolve: (confirmed: boolean) => void
}

type Host = {
  toast: (toast: ToastMessage) => void
  confirm: (request: ConfirmRequest) => void
}

// <Feedback /> se registra aquí al montarse. Así se puede avisar desde
// cualquier función, sin hooks ni contexto.
let host: Host | null = null
let nextId = 1

export function registerFeedbackHost(value: Host | null) {
  host = value
}

const show = (kind: ToastKind, message: string | null | undefined) => {
  if (message) host?.toast({ id: nextId++, kind, message })
}

export const toast = {
  error: (message: string | null | undefined) => show('error', message),
  success: (message: string | null | undefined) => show('success', message),
}

/** Sustituye a window.confirm(). Resuelve a false si se cancela. */
export function confirmAction(message: string, confirmLabel = 'Eliminar'): Promise<boolean> {
  return new Promise((resolve) => {
    if (host) host.confirm({ message, confirmLabel, resolve })
    else resolve(false)
  })
}

/** Abre el diálogo de acceso, que vive en el Header. */
export function requireAuth() {
  window.dispatchEvent(new Event('kv:auth-required'))
}
