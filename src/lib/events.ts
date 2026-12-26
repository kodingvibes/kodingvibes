import type { Tables } from '@/types/database'

type EventDates = Pick<Tables<'events'>, 'status' | 'start_date' | 'end_date'>

// Duración que se asume cuando el evento no tiene fecha de fin.
const DEFAULT_DURATION_MS = 2 * 60 * 60 * 1000

/**
 * En la base de datos el estado se queda en 'upcoming' salvo que se cambie a
 * mano, así que el avance del evento se deduce de sus fechas.
 */
export function getEventStatus(event: EventDates, now: number = Date.now()): string {
  if (event.status === 'cancelled' || event.status === 'completed') return event.status

  const start = new Date(event.start_date).getTime()
  const end = event.end_date ? new Date(event.end_date).getTime() : start + DEFAULT_DURATION_MS

  if (end < now) return 'completed'
  return start <= now ? 'ongoing' : 'upcoming'
}
