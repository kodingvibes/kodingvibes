import { Link } from '@/i18n/navigation'
import { LayoutList, Plus } from 'lucide-react'
import { ChannelIcon } from './ui/Avatar'
import { NavPending } from './ui/NavPending'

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
  const itemClass = (active: boolean) =>
    `flex flex-shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
      active ? 'bg-card font-semibold text-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
    }`

  return (
    <nav
      aria-label="Canales"
      className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:sticky lg:top-24 lg:mx-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:px-0"
    >
      <ul className="flex gap-1 lg:flex-col">
        <li>
          <Link href={hrefFor(null)} scroll={false} aria-current={activeSlug ? undefined : 'page'} className={itemClass(!activeSlug)}>
            <span className="flex h-6 w-6 items-center justify-center" aria-hidden>
              <LayoutList className="h-[18px] w-[18px]" />
            </span>
            Todo
            <NavPending />
          </Link>
        </li>
        {channels.map((channel) => (
          <li key={channel.id}>
            <Link
              href={hrefFor(channel.slug)}
              scroll={false}
              aria-current={activeSlug === channel.slug ? 'page' : undefined}
              className={itemClass(activeSlug === channel.slug)}
            >
              <ChannelIcon channel={channel} size={24} />
              <span className="max-w-[11rem] truncate">{channel.name}</span>
              <NavPending />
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
