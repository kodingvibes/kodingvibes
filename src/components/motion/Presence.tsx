'use client'

import { useEffect, useRef, useState } from 'react'

// Igual que las animaciones de salida de globals.css ([data-closing]).
const EXIT_MS = 160

/**
 * Mantiene montado lo que acaba de cerrarse mientras dura su animación de
 * salida. Uso: <Presence>{abierto && <div className="menu">…</div>}</Presence>
 *
 * Al cerrar conserva el último contenido, así que un diálogo puede vaciar sus
 * datos en el mismo momento sin que se vea.
 */
export function Presence({ children }: { children: React.ReactNode }) {
  const open = Boolean(children)
  const lastRef = useRef<React.ReactNode>(children)
  const [exiting, setExiting] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)

  if (open !== wasOpen) {
    setWasOpen(open)
    setExiting(!open)
  }

  useEffect(() => {
    if (open) lastRef.current = children
  })

  useEffect(() => {
    if (!exiting) return
    const timer = setTimeout(() => setExiting(false), EXIT_MS)
    return () => clearTimeout(timer)
  }, [exiting])

  if (!open && !exiting) return null

  return (
    <div className="contents" data-closing={open ? undefined : ''} aria-hidden={open ? undefined : true}>
      {open ? children : lastRef.current}
    </div>
  )
}

/** Contenido que se despliega y se recoge empujando lo de abajo. */
export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <Presence>
      {open && (
        <div className="collapse-y">
          <div>{children}</div>
        </div>
      )}
    </Presence>
  )
}
