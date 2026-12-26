'use client'

import { createContext, useContext, useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

type DocumentWithTransition = {
  startViewTransition?: (update: () => void) => { ready: Promise<void> }
}

interface ThemeContextType {
  theme: Theme
  /** El botón pulsado: de ahí sale el tema nuevo. */
  toggleTheme: (origin?: Element) => void
  mounted: boolean
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: () => {},
  mounted: false,
})

// La barra del navegador sigue al tema elegido, no al del sistema.
const paintBrowserBar = (theme: Theme) => {
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute('content', theme === 'dark' ? '#1c1928' : '#ffffff')
  })
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    const savedTheme = localStorage.getItem('theme') as Theme
    if (savedTheme) {
      setTheme(savedTheme)
      document.documentElement.classList.toggle('dark', savedTheme === 'dark')
      paintBrowserBar(savedTheme)
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      setTheme('dark')
      document.documentElement.classList.add('dark')
    }
  }, [])

  const toggleTheme = (origin?: Element) => {
    const newTheme = theme === 'light' ? 'dark' : 'light'
    const apply = () => {
      document.documentElement.classList.toggle('dark', newTheme === 'dark')
      paintBrowserBar(newTheme)
    }
    setTheme(newTheme)
    localStorage.setItem('theme', newTheme)

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply()
      return
    }

    // El tema nuevo se extiende desde el botón; sin View Transitions, funde.
    const start = (document as unknown as DocumentWithTransition).startViewTransition
    if (!start) {
      apply()
      document.body.animate?.([{ opacity: 0.4 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
      return
    }

    const rect = origin?.getBoundingClientRect()
    const x = rect?.width ? rect.left + rect.width / 2 : window.innerWidth
    const y = rect?.width ? rect.top + rect.height / 2 : 0
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

    start.call(document, apply).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::view-transition-new(root)' }
      )
    }).catch(() => {})
  }

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, mounted }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  return context
}
