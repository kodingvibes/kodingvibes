'use client'

import { Check, X } from 'lucide-react'
import { notificationIcons } from '@/lib/notification-meta'
import { formatDistanceToNow } from '@/lib/utils'
import type { Notification } from '@/types/notifications'

interface NotificationRowProps {
  notification: Notification
  onOpen: (notification: Notification) => void
  onRead: (id: string) => void
  onDelete: (id: string) => void
}

export function NotificationRow({ notification, onOpen, onRead, onDelete }: NotificationRowProps) {
  const Icon = notificationIcons[notification.type]
  const unread = !notification.is_read

  return (
    <li className="flex items-start gap-1 border-b border-border last:border-0">
      <button
        type="button"
        onClick={() => onOpen(notification)}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-3 py-3 text-left transition-colors hover:bg-muted active:bg-input/60"
      >
        <Icon aria-hidden className={`mt-0.5 h-5 w-5 flex-shrink-0 transition-colors duration-200 ${unread ? 'text-primary' : 'text-muted-foreground'}`} />
        <span className="min-w-0 text-sm">
          {unread && <span className="sr-only">Sin leer: </span>}
          <span className={`line-clamp-1 transition-[font-weight] duration-200 ${unread ? 'font-semibold' : 'font-normal'}`}>{notification.title}</span>
          <span className="line-clamp-2 text-muted-foreground">{notification.message}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {formatDistanceToNow(notification.created_at)}
          </span>
        </span>
      </button>
      <span className="flex flex-shrink-0 pt-2">
        {/* Leída, conserva su hueco para que el texto no cambie de ancho. */}
        <button
          onClick={() => onRead(notification.id)}
          className={`icon-btn h-8 w-8 transition-all duration-150 ${unread ? '' : 'invisible scale-75 opacity-0'}`}
          aria-label="Marcar como leída"
          title="Marcar como leída"
        >
          <Check className="h-4 w-4" />
        </button>
        <button onClick={() => onDelete(notification.id)} className="icon-btn h-8 w-8" aria-label="Eliminar notificación" title="Eliminar">
          <X className="h-4 w-4" />
        </button>
      </span>
    </li>
  )
}
