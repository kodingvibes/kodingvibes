'use client'

import { useEffect, useRef } from 'react'
import { canAnimate, EASE_OUT } from '@/lib/motion'

// Cuánto puede tardar el contenido nuevo (una imagen, por ejemplo) en tomar su tamaño.
const SETTLE_MS = 1200

interface AutoHeightProps {
  /** Al cambiar, la altura pasa de la anterior a la nueva y el contenido funde. */
  id: string
  className?: string
  children: React.ReactNode
}

/**
 * Hueco que cambia de contenido sin que salte lo de abajo. Solo anima tras un
 * cambio de `id`: al escribir o redimensionar un campo la altura sigue al instante.
 */
export function AutoHeight({ id, className, children }: AutoHeightProps) {
  const ref = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const previousId = useRef(id)
  const changedAt = useRef(0)

  useEffect(() => {
    if (previousId.current === id) return
    previousId.current = id
    changedAt.current = Date.now()
    if (canAnimate()) inner.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
  }, [id])

  useEffect(() => {
    const box = ref.current
    const content = inner.current
    if (!box || !content || typeof ResizeObserver === 'undefined') return

    let height = content.offsetHeight
    let running: Animation | undefined
    const observer = new ResizeObserver(() => {
      const next = content.offsetHeight
      if (Math.abs(next - height) < 1) return
      const from = running?.playState === 'running' ? box.offsetHeight : height
      height = next
      running?.cancel()
      if (Date.now() - changedAt.current > SETTLE_MS || !canAnimate()) return
      running = box.animate(
        [{ height: `${from}px`, overflow: 'hidden' }, { height: `${next}px`, overflow: 'hidden' }],
        { duration: 220, easing: EASE_OUT }
      )
    })
    observer.observe(content)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={ref} className={className}>
      {/* flow-root: los márgenes del contenido cuentan en la altura medida. */}
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </div>
  )
}
