'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from '@/i18n/navigation'
import { canAnimate, EASE_OUT } from '@/lib/motion'

/**
 * Entrada suave al cambiar de página. No actúa en la primera carga: retrasaría
 * el primer pintado y no responde a ninguna acción.
 */
export function PageMotion() {
  const pathname = usePathname()
  const previous = useRef(pathname)

  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (!canAnimate()) return

    document.querySelector('main')?.animate(
      [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 240, easing: EASE_OUT }
    )
  }, [pathname])

  return null
}
