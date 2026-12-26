'use client'

import { useEffect, type RefObject } from 'react'
import { canAnimate } from '@/lib/motion'

const STAGGER_MS = 70

// Al quitar la espera arranca la animación de .reveal (ver globals.css).
const reveal = (element: HTMLElement) => delete element.dataset.reveal

let observer: IntersectionObserver | null = null

// Uno para todos: así los que aparecen a la vez entran escalonados.
const getObserver = () => {
  observer ??= new IntersectionObserver((entries) => {
    entries
      .filter((entry) => entry.isIntersecting)
      .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      .forEach((entry, index) => {
        observer?.unobserve(entry.target)
        setTimeout(() => reveal(entry.target as HTMLElement), index * STAGGER_MS)
      })
  }, { rootMargin: '0px 0px -6% 0px' })
  return observer
}

/**
 * Para elementos con la clase `reveal`: los que están más abajo de la pantalla
 * esperan a aparecer en ella para entrar. Los demás entran solo con CSS, desde
 * el primer pintado y también sin JavaScript.
 */
export function useReveal(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined' || !canAnimate()) return
    if (element.getBoundingClientRect().top <= window.innerHeight) return

    element.dataset.reveal = 'wait'
    // El escalonado de la carga no cuenta aquí: lo marca el observador.
    element.style.animationDelay = '0ms'
    const shared = getObserver()
    shared.observe(element)
    // Con el teclado se puede llegar antes de que aparezca.
    const handleFocus = () => reveal(element)
    element.addEventListener('focusin', handleFocus, { once: true })
    return () => {
      shared.unobserve(element)
      element.removeEventListener('focusin', handleFocus)
      reveal(element)
    }
  }, [ref])
}
