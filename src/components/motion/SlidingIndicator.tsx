'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

const ACTIVE = '[aria-current="page"], [aria-selected="true"], [aria-pressed="true"]'

/**
 * Marca que se desliza hasta el elemento activo de su contenedor, que debe ser
 * `relative`. Hasta que mide (y sin JavaScript) el estilo del propio elemento
 * activo hace de marca; después lo anula la clase `has-indicator`.
 */
export function SlidingIndicator({ className }: { className: string }) {
  const ref = useRef<HTMLSpanElement>(null)

  useIsomorphicLayoutEffect(() => {
    const mark = ref.current
    const container = mark?.parentElement
    const active = container?.querySelector<HTMLElement>(ACTIVE)
    if (!mark || !container || !active) return

    const place = () => {
      const from = container.getBoundingClientRect()
      const to = active.getBoundingClientRect()
      mark.style.width = `${to.width}px`
      mark.style.height = `${to.height}px`
      mark.style.transform = `translate(${to.left - from.left + container.scrollLeft}px, ${to.top - from.top + container.scrollTop}px)`
    }

    const first = !container.classList.contains('has-indicator')
    if (first) mark.style.transition = 'none'
    place()
    container.classList.add('has-indicator')
    if (first) {
      void mark.offsetWidth
      mark.style.transition = ''
    }

    // Al medir, el botón puede seguir encogido por la pulsación.
    active.addEventListener('transitionend', place)
    const release = () => active.removeEventListener('transitionend', place)

    if (typeof ResizeObserver === 'undefined') return release
    const observer = new ResizeObserver(place)
    observer.observe(container)
    observer.observe(active)
    return () => {
      release()
      observer.disconnect()
    }
  })

  return <span ref={ref} aria-hidden className={`indicator ${className}`} />
}
