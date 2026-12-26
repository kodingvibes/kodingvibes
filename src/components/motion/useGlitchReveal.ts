'use client'

import { useEffect, type RefObject } from 'react'
import { canAnimate } from '@/lib/motion'

const DURATION_MS = 520
const STAGGER_MS = 70

const run = (element: HTMLElement) => {
  element.dataset.glitch = 'run'
  setTimeout(() => delete element.dataset.glitch, DURATION_MS)
}

const reveal = (element: HTMLElement) => {
  run(element)

  // La imagen tiene su propio glitch, cuando de verdad ha llegado.
  const frame = element.querySelector<HTMLElement>('.glitch-image')
  const image = frame?.querySelector('img')
  if (!frame || !image) return
  if (image.complete) run(frame)
  else image.addEventListener('load', () => run(frame), { once: true })
}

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
 * Glitch de entrada la primera vez que el elemento aparece en pantalla. Solo se
 * oculta a la espera lo que está más abajo, y solo con JavaScript: lo que ya se
 * veía al cargar no desaparece.
 */
export function useGlitchReveal(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined' || !canAnimate()) return

    if (element.getBoundingClientRect().top > window.innerHeight) element.dataset.glitch = 'wait'
    const shared = getObserver()
    shared.observe(element)
    return () => {
      shared.unobserve(element)
      delete element.dataset.glitch
    }
  }, [ref])
}
