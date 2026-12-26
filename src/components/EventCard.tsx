'use client'

import { Link } from '@/i18n/navigation'
import { MapPin, Video } from 'lucide-react'
import { plural } from '@/lib/format'
import type { Tables } from '@/types/database'
import { getEventStatus } from '@/lib/events'
import { getPublicProfileHref } from '@/lib/profile'
import { validateURL } from '@/lib/security/validation'

type Event = Tables<'events'> & {
  users?: { name: string | null; username: string | null } | null
  attendee_count?: number
}

interface EventCardProps {
  event: Event
}

export default function EventCard({ event }: EventCardProps) {
  const status = getEventStatus(event)
  // Quien crea el evento escribe el enlace: solo se muestra si es http(s)
  const meetingLink = event.event_type === 'online' && event.meeting_link
    ? validateURL(event.meeting_link).sanitized
    : undefined

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return new Intl.DateTimeFormat('es-ES', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date)
  }

  const start = new Date(event.start_date)
  const statusNote = { ongoing: 'En curso', completed: 'Finalizado', cancelled: 'Cancelado' }[status as string]

  return (
    <article className="flex gap-4 border-b border-border py-5">
      <div aria-hidden className="flex h-14 w-14 flex-shrink-0 flex-col items-center justify-center rounded-xl bg-muted">
        <span className="text-xl font-bold leading-none">{start.getDate()}</span>
        <span className="mt-0.5 text-xs text-muted-foreground">
          {new Intl.DateTimeFormat('es-ES', { month: 'short' }).format(start)}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <h3 className={`text-lg font-semibold leading-snug ${status === 'cancelled' ? 'line-through' : ''}`}>
          {event.title}
        </h3>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {formatDate(event.start_date)}
          {event.end_date && ` a ${formatDate(event.end_date)}`}
          {statusNote && <strong className="ml-2 font-semibold text-foreground">{statusNote}</strong>}
        </p>
        {event.description && <p className="mt-2 line-clamp-2 max-w-[68ch]">{event.description}</p>}

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {meetingLink ? (
            <a
              href={meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
            >
              <Video className="h-4 w-4" aria-hidden />
              Entrar a la reunión
            </a>
          ) : (
            <span className="inline-flex min-w-0 items-center gap-1.5">
              {event.event_type === 'online' ? (
                <Video className="h-4 w-4" aria-hidden />
              ) : (
                <MapPin className="h-4 w-4 flex-shrink-0" aria-hidden />
              )}
              {event.event_type === 'online' ? 'Online' : event.location || 'Presencial'}
            </span>
          )}
          {typeof event.attendee_count === 'number' && (
            <span>
              {plural(event.attendee_count, 'asistente')}
              {event.max_attendees ? ` de ${event.max_attendees}` : ''}
            </span>
          )}
          {event.users && (
            <span>
              Organiza{' '}
              <Link
                href={getPublicProfileHref(event.users.username || null, event.created_by)}
                className="font-semibold text-foreground hover:underline"
              >
                @{event.users.username || 'usuario'}
              </Link>
            </span>
          )}
        </div>
      </div>
    </article>
  )
}
