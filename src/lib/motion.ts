export const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

/** Las animaciones de JavaScript no las frena el CSS de prefers-reduced-motion. */
export function canAnimate(): boolean {
  return (
    typeof Element.prototype.animate === 'function' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export const NAVIGATE_EVENT = 'kv:navigate'

/** Una navegación terminó, o la sustituyó otra. */
export const NAVIGATE_END_EVENT = 'kv:navigate-end'

/**
 * Muestra la barra de progreso. Llamar junto a router.push(); los enlaces ya lo
 * hacen solos. Con `href` (sin idioma) no arranca si ya se está en esa página.
 */
export function startNavigation(href?: string) {
  const here = window.location.pathname.replace(/^\/[a-z]{2}(?=\/|$)/, '') + window.location.search
  if (href === here) return
  window.dispatchEvent(new Event(NAVIGATE_EVENT))
}
