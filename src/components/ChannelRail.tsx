'use client'

import { useEffect, useRef } from 'react'
import { usePressed } from '@/hooks/usePressed'
import { Link } from '@/i18n/navigation'
import { LayoutList, Plus } from 'lucide-react'
import { SlidingIndicator } from './motion/SlidingIndicator'
import { ChannelIcon } from './ui/Avatar'

interface RailChannel {
  id: string
  name: string
  slug: string
  color: string | null
  icon_url: string | null
}

interface ChannelRailProps {
  channels: RailChannel[]
  activeSlug: string | null
  hrefFor: (slug: string | null) => string
}

/**
 * Canales como navegación: columna fija en escritorio y tira horizontal en
 * móvil. Es la misma lista de enlaces, así que funciona sin JavaScript.
 */
export default function ChannelRail({ channels, activeSlug, hrefFor }: ChannelRailProps) {
  const [current, press] = usePressed(activeSlug)
  const navRef = useRef<HTMLElement>(null)
  const firstRef = useRef(true)

  // En móvil la tira se desplaza hasta el canal activo, sin mover la página.
  useEffect(() => {
    const nav = navRef.current
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    const behavior = firstRef.current ? 'auto' : 'smooth'
    firstRef.current = false
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return

    const box = active.getBoundingClientRect()
    const left = nav.scrollLeft + box.left - nav.getBoundingClientRect().left - (nav.clientWidth - box.width) / 2
    nav.scrollTo({ left, behavior })
  }, [current])

  const itemClass = (active: boolean) =>
    `flex flex-shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
      active ? 'indicated bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
    }`

  return (
    <nav
      ref={navRef}
      aria-label="Canales"
      className="no-scrollbar relative -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:px-0"
    >
      <SlidingIndicator className="rounded-lg bg-card shadow-sm" />
      <ul className="relative flex gap-1 lg:flex-col">
        <li>
          <Link href={hrefFor(null)} scroll={false} onClick={(event) => press(event, null)} aria-current={current ? undefined : 'page'} className={itemClass(!current)}>
            <span className="flex h-6 w-6 items-center justify-center" aria-hidden>
              <LayoutList className="h-[18px] w-[18px]" />
            </span>
            Todo
          </Link>
        </li>
        {channels.map((channel) => (
          <li key={channel.id}>
            <Link
              href={hrefFor(channel.slug)}
              scroll={false}
              onClick={(event) => press(event, channel.slug)}
              aria-current={current === channel.slug ? 'page' : undefined}
              className={itemClass(current === channel.slug)}
            >
              <ChannelIcon channel={channel} size={24} />
              <span className="max-w-[11rem] truncate">{channel.name}</span>
            </Link>
          </li>
        ))}
        <li className="lg:mt-2">
          <Link href="/channels/create" className={itemClass(false)}>
            <span className="flex h-6 w-6 items-center justify-center" aria-hidden>
              <Plus className="h-[18px] w-[18px]" />
            </span>
            Crear canal
          </Link>
        </li>
      </ul>
    </nav>
  )
}
