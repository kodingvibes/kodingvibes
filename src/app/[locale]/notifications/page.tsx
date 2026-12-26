'use client';

import { NotificationRow } from '@/components/NotificationRow';
import { notificationHref } from '@/lib/notification-meta';
import { useRouter } from '@/i18n/navigation';
import { useNotifications } from '@/hooks/useNotifications';
import type { Notification } from '@/types/notifications';

export const dynamic = 'force-dynamic'

export default function NotificationsPage() {
  const router = useRouter();
  const {
    notifications,
    unreadCount,
    loading,
    error,
    hasMore,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    loadMore
  } = useNotifications({ limit: 20 });

  const handleNotificationClick = async (notification: Notification) => {
    if (!notification.is_read) {
      await markAsRead(notification.id);
    }

    const href = notificationHref(notification);
    if (href) router.push(href);
  };

  const firstLoad = loading && notifications.length === 0;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-32 pt-8 sm:px-6 sm:pb-16">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <h1 className="font-display text-2xl font-semibold">Notificaciones</h1>
        {unreadCount > 0 && (
          <button onClick={markAllAsRead} className="btn btn-outline">
            Marcar todas como leídas
          </button>
        )}
      </header>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-destructive/10 p-4 text-destructive">
          {error}
        </p>
      )}

      {firstLoad ? (
        <div aria-hidden className="space-y-3 pt-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-16" />
          ))}
        </div>
      ) : notifications.length === 0 && !error ? (
        <div className="py-16">
          <h2 className="text-lg font-semibold">No tienes notificaciones</h2>
          <p className="mt-1 text-muted-foreground">Aquí verás los votos y las respuestas a lo que publiques.</p>
        </div>
      ) : (
        <>
          <ul className="pt-2">
            {notifications.map((notification) => (
              <NotificationRow
                key={notification.id}
                notification={notification}
                onOpen={handleNotificationClick}
                onRead={markAsRead}
                onDelete={deleteNotification}
              />
            ))}
          </ul>
          {hasMore && (
            <button onClick={loadMore} disabled={loading} className="btn btn-outline mt-6">
              {loading ? 'Cargando' : 'Cargar más'}
            </button>
          )}
        </>
      )}
    </main>
  );
}
