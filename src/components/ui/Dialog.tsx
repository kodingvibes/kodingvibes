'use client'

import { useEffect, useRef } from 'react'
import { lockScroll } from '@/lib/scroll-lock'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

interface DialogProps {
  title: string
  onClose: () => void
  size?: 'sm' | 'lg'
  /** En formularios, `false`: un toque fuera o Escape no debe borrar lo escrito. */
  dismissible?: boolean
  children: React.ReactNode
}

/**
 * Diálogo modal. Encierra el foco, se cierra con Escape o al pulsar fuera y
 * devuelve el foco a quien lo abrió. No usa <dialog>: falta en navegadores que
 * .browserslistrc todavía soporta.
 */
export function Dialog({ title, onClose, size = 'sm', dismissible = true, children }: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const dismissibleRef = useRef(dismissible)
  dismissibleRef.current = dismissible

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const unlock = lockScroll()
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (dismissibleRef.current) onCloseRef.current()
        return
      }
      if (event.key !== 'Tab' || !panel) return

      const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE)
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      unlock()
      // Mientras se cierra, el foco puede haber pasado ya a otro sitio.
      if (!document.activeElement || document.activeElement === document.body) opener?.focus()
    }
  }, [])

  return (
    <div
      className="fade-in fixed left-0 top-0 z-[200] flex h-full w-full items-end justify-center bg-black/50 p-4 sm:items-center"
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`dialog-in max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-card p-6 text-foreground shadow-2xl ${
          size === 'lg' ? 'max-w-xl' : 'max-w-sm'
        }`}
      >
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  )
}
