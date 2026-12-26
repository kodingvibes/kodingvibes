'use client';

import { useState, useRef, useEffect } from 'react';
import { Bell, Check } from 'lucide-react';
import { ListMotion } from '@/components/motion/ListMotion';
import { Collapse, Presence } from '@/components/motion/Presence';
import { NotificationRow } from '@/components/NotificationRow';
import { toast } from '@/lib/feedback';
import { startNavigation } from '@/lib/motion';
import { notificationHref } from '@/lib/notification-meta';
import { Link, useRouter } from '@/i18n/navigation';
import { useNotifications, useNotificationPermission } from '@/hooks/useNotifications';
import type { Notification } from '@/types/notifications';

export function NotificationBell() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { 
    notifications, 
    unreadCount, 
    loading, 
    markAsRead, 
    markAllAsRead, 
    deleteNotification,
    refreshNotifications 
  } = useNotifications({ limit: 10 });
  const { permission, requestPermission } = useNotificationPermission();

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleNotificationClick = (notification: Notification) => {
    setIsOpen(false);
    if (!notification.is_read) void markAsRead(notification.id);

    const href = notificationHref(notification);
    if (!href) return;
    startNavigation(href);
    router.push(href);
  };

  const handlePermission = async () => {
    if (await requestPermission()) toast.success('Te avisaremos también en el navegador');
    else toast.error('El navegador tiene bloqueados los avisos de este sitio');
  };

  // La insignia solo rebota cuando llega algo nuevo, no al ir leyendo.
  const [badge, setBadge] = useState({ count: unreadCount, bumps: 0 });
  if (badge.count !== unreadCount) {
    setBadge({ count: unreadCount, bumps: badge.bumps + (unreadCount > badge.count ? 1 : 0) });
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => {
          setIsOpen(!isOpen);
          if (!isOpen) {
            refreshNotifications();
          }
        }}
        className="icon-btn relative"
        aria-label={unreadCount > 0 ? `Notificaciones (${unreadCount} sin leer)` : 'Notificaciones'}
        aria-expanded={isOpen}
      >
        <Bell className="h-5 w-5" />
        <Presence>{unreadCount > 0 && (
          <span
            key={badge.bumps}
            className="vote-pop absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}</Presence>
      </button>

      <Presence>{isOpen && (
        <div className="menu fixed inset-x-4 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <h2 className="font-semibold">Notificaciones</h2>
            {unreadCount > 0 && (
              <button onClick={markAllAsRead} className="icon-btn h-8 w-8" title="Marcar todas como leídas" aria-label="Marcar todas como leídas">
                <Check className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <div aria-hidden className="space-y-2 p-3">
                <div className="skeleton h-12" />
                <div className="skeleton h-12" />
              </div>
            ) : notifications.length === 0 ? (
              <p className="px-3 pb-4 pt-1 text-sm text-muted-foreground">
                Aquí verás los votos y las respuestas a lo que publiques.
              </p>
            ) : (
              <ListMotion as="ul" layer={60}>
                {notifications.map((notification) => (
                  <NotificationRow
                    key={notification.id}
                    notification={notification}
                    onOpen={handleNotificationClick}
                    onRead={markAsRead}
                    onDelete={deleteNotification}
                  />
                ))}
              </ListMotion>
            )}
          </div>

          <Collapse open={permission !== 'granted'}>
            <button onClick={handlePermission} className="menu-item mt-1 text-muted-foreground">
              <Bell className="h-4 w-4" />
              Avisarme también en el navegador
            </button>
          </Collapse>
          {notifications.length > 0 && (
            <Link href="/notifications" className="menu-item font-semibold" onClick={() => setIsOpen(false)}>
              Ver todas
            </Link>
          )}
        </div>
      )}</Presence>
    </div>
  );
}
