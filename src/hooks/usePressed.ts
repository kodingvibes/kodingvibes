'use client'

import { useEffect, useState } from 'react'
import { NAVIGATE_END_EVENT } from '@/lib/motion'

/**
 * Marca lo pulsado antes de que responda el servidor. Devuelve lo pulsado hasta
 * que cambia el valor real, que siempre manda, o hasta que esa navegación acaba o
 * la sustituye otra.
 */
export function usePressed<T>(value: T): [T, (event: React.MouseEvent, next: T) => void] {
  const [seen, setSeen] = useState(value)
  const [pressed, setPressed] = useState<{ value: T } | null>(null)

  if (seen !== value) {
    setSeen(value)
    setPressed(null)
  }

  useEffect(() => {
    const reset = () => setPressed(null)
    window.addEventListener(NAVIGATE_END_EVENT, reset)
    return () => window.removeEventListener(NAVIGATE_END_EVENT, reset)
  }, [])

  const press = (event: React.MouseEvent, next: T) => {
    // Con estas teclas el enlace se abre en otra pestaña y esta no cambia.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    setPressed({ value: next })
  }

  return [pressed ? pressed.value : value, press]
}
