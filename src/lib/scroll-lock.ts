let locks = 0
let previous = { overflow: '', paddingRight: '' }

/**
 * Impide desplazar la página bajo un diálogo o panel. Devuelve la función que lo
 * libera. Lleva la cuenta porque uno puede abrirse mientras otro se cierra.
 */
export function lockScroll(): () => void {
  const { style } = document.body
  if (locks++ === 0) {
    previous = { overflow: style.overflow, paddingRight: style.paddingRight }
    // Sin barra de desplazamiento la página se ensancha: se compensa para que no salte.
    const scrollbar = window.innerWidth - document.documentElement.clientWidth
    if (scrollbar > 0) style.paddingRight = `${scrollbar}px`
    style.overflow = 'hidden'
  }

  let released = false
  return () => {
    if (released) return
    released = true
    if (--locks === 0) Object.assign(style, previous)
  }
}
