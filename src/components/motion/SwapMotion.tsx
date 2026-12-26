'use client'

import { useEffect, useRef } from 'react'
import { canAnimate, EASE_OUT } from '@/lib/motion'

interface SwapMotionProps {
  /** Al cambiar, el contenido nuevo entra con un fundido corto. */
  id: string
  as?: 'div' | 'span'
  className?: string
  children: React.ReactNode
}

/** Pestañas, orden y etiquetas que cambian en el mismo sitio. No anima la primera carga. */
export function SwapMotion({ id, as = 'div', className, children }: SwapMotionProps) {
  const ref = useRef<HTMLElement>(null)
  const previous = useRef(id)
  const Tag = as as 'div'

  useEffect(() => {
    if (previous.current === id) return
    previous.current = id
    if (!canAnimate()) return

    ref.current?.animate(
      [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, easing: EASE_OUT }
    )
  }, [id])

  return (
    <Tag ref={ref as React.RefObject<HTMLDivElement>} className={className}>
      {children}
    </Tag>
  )
}
