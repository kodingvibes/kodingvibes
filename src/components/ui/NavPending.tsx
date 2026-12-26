'use client'

import { createPortal } from 'react-dom'
import { useLinkStatus } from 'next/link'

/**
 * Barra de progreso mientras carga la página de destino. Va dentro de un Link:
 * un loading.tsx mostraría esqueletos, pero dejaría sin contenido a los
 * navegadores sin JavaScript (ver ClientLayout).
 */
export function NavPending() {
  const { pending } = useLinkStatus()
  // En <body>: dentro del enlace, su z-index quedaría bajo la cabecera fija.
  return pending ? createPortal(<span aria-hidden className="nav-progress" />, document.body) : null
}
