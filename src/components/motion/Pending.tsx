interface PendingProps {
  /** true mientras se espera la respuesta. */
  on: boolean
  children: React.ReactNode
}

/**
 * Contenido de un botón que espera: el texto cede su sitio a un indicador sin
 * que el botón cambie de ancho. El botón lleva además `disabled`.
 */
export function Pending({ on, children }: PendingProps) {
  return (
    <span className="pending" data-on={on ? '' : undefined}>
      <span className="pending-label">{children}</span>
      <span aria-hidden className="spinner" />
      {on && <span className="sr-only" role="status">Procesando</span>}
    </span>
  )
}
