'use client'

import { useLinkStatus } from 'next/link'

/**
 * Barra de progreso mientras carga la página de destino. Va dentro de un Link:
 * un loading.tsx mostraría esqueletos, pero dejaría sin contenido a los
 * navegadores sin JavaScript (ver ClientLayout).
 */
export function NavPending() {
  const { pending } = useLinkStatus()
  return pending ? <span aria-hidden className="nav-progress" /> : null
}
