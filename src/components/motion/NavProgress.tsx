'use client'

import { useEffect, useRef } from 'react'
import { NAVIGATE_END_EVENT, NAVIGATE_EVENT } from '@/lib/motion'

const SHOW_AFTER_MS = 120
const GIVE_UP_MS = 15000

/**
 * Barra de progreso de toda la app: arranca al pulsar cualquier enlace interno
 * (o con startNavigation) y se completa cuando cambia la URL. Escucha en el
 * documento, y no dentro de cada Link, para no perderse los de un menú que se
 * cierra al pulsarlos.
 *
 * Mientras dura, <html data-navigating> vale `same` si solo cambian los
 * parámetros de la página actual, y globals.css atenúa la lista.
 */
export function NavProgress() {
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const root = document.documentElement
    let progress: Animation | undefined
    let poll: ReturnType<typeof setInterval> | undefined
    let startedAt = 0

    const stop = (complete: boolean) => {
      if (!poll) return
      clearInterval(poll)
      poll = undefined
      delete root.dataset.navigating
      window.dispatchEvent(new Event(NAVIGATE_END_EVENT))

      const bar = ref.current
      if (bar && progress) {
        const transform = getComputedStyle(bar).transform
        progress.cancel()
        if (complete && Date.now() - startedAt > SHOW_AFTER_MS) {
          bar.animate(
            [
              { transform, opacity: 1 },
              { transform: 'scaleX(1)', opacity: 1, offset: 0.5 },
              { transform: 'scaleX(1)', opacity: 0 },
            ],
            { duration: 320, easing: 'ease-out' }
          )
        }
      }
      progress = undefined
    }

    const start = (samePage: boolean) => {
      stop(false)
      const from = window.location.href
      startedAt = Date.now()
      root.dataset.navigating = samePage ? 'same' : 'page'
      progress = ref.current?.animate?.(
        [{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(0.9)', opacity: 1 }],
        { duration: 6000, delay: SHOW_AFTER_MS, easing: 'cubic-bezier(0.1, 0.7, 0.2, 1)', fill: 'forwards' }
      )
      poll = setInterval(() => {
        if (window.location.href !== from) stop(true)
        else if (Date.now() - startedAt > GIVE_UP_MS) stop(false)
      }, 60)
    }

    const handleClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = (event.target as Element | null)?.closest?.('a')
      if (!link?.href || link.hasAttribute('download') || (link.target && link.target !== '_self')) return

      const { origin, pathname, search } = window.location
      const url = new URL(link.href)
      if (url.origin !== origin) return
      if (url.pathname === pathname && url.search === search) {
        // Vuelve a donde ya está: Next descarta la navegación que hubiera en curso.
        stop(false)
        return
      }
      start(url.pathname === pathname)
    }

    const handleNavigate = () => start(false)
    // Al volver con el botón Atrás desde otra web, la página puede seguir viva.
    const handleShow = () => stop(false)

    document.addEventListener('click', handleClick, true)
    window.addEventListener(NAVIGATE_EVENT, handleNavigate)
    window.addEventListener('pageshow', handleShow)
    return () => {
      stop(false)
      document.removeEventListener('click', handleClick, true)
      window.removeEventListener(NAVIGATE_EVENT, handleNavigate)
      window.removeEventListener('pageshow', handleShow)
    }
  }, [])

  return <span ref={ref} aria-hidden className="nav-progress" />
}
