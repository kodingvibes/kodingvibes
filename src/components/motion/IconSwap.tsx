interface IconSwapProps {
  on: boolean
  /** Icono en reposo. */
  off: React.ReactNode
  /** Icono mientras `on` es true. */
  children: React.ReactNode
}

/** Dos iconos en el mismo hueco: uno gira y se va mientras entra el otro. */
export function IconSwap({ on, off, children }: IconSwapProps) {
  return (
    <span className="icon-swap" data-on={on ? '' : undefined}>
      <span>{off}</span>
      <span>{children}</span>
    </span>
  )
}
