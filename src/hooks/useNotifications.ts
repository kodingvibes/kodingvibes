'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Notification } from '@/types/notifications';
import { toast } from '@/lib/feedback';

interface UseNotificationsOptions {
  limit?: number;
}

interface UseNotificationsReturn {
  notifications: Notification[];
  unreadCount: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  hasMore: boolean;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (notificationId: string) => Promise<void>;
  refreshNotifications: () => Promise<void>;
  loadMore: () => Promise<void>;
}

type NotificationChange =
  | { update: (prev: Notification[]) => Notification[] }
  | { unreadCount: number };

// The bell and /notifications each mount the hook; changes made in one are
// applied to every mounted instance so the badge and the list stay in sync.
const changeListeners = new Set<(change: NotificationChange) => void>();

function broadcast(change: NotificationChange) {
  changeListeners.forEach(listener => listener(change));
}

export function useNotifications(options: UseNotificationsOptions = {}): UseNotificationsReturn {
  const { limit = 50 } = options;
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const supabase = createClient();
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    const listener = (change: NotificationChange) => {
      if ('update' in change) {
        setNotifications(change.update);
      } else {
        setUnreadCount(change.unreadCount);
      }
    };
    changeListeners.add(listener);
    return () => {
      changeListeners.delete(listener);
    };
  }, []);

  const refreshUnreadCount = useCallback(async (userId: string) => {
    const { count, error: countError } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (countError) {
      console.error('Error counting unread notifications:', countError);
      return;
    }
    broadcast({ unreadCount: count ?? 0 });
  }, [supabase]);

  const fetchNotifications = useCallback(async (offset = 0, append = false) => {
    try {
      // Al refrescar se conserva lo que ya se veía, sin volver al esqueleto.
      if (append) setLoadingMore(true);
      else if (!loadedRef.current) setLoading(true);
      setError(null);

      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        setNotifications([]);
        setLoading(false);
        return;
      }

      userIdRef.current = user.id;

      // One extra row tells whether there are more without an exact count.
      const [{ data, error: fetchError }] = await Promise.all([
        supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit)
          .returns<Notification[]>(),
        append ? undefined : refreshUnreadCount(user.id),
      ]);

      if (fetchError) {
        throw fetchError;
      }

      const rows = data || [];
      const newNotifications = rows.slice(0, limit);

      if (append) {
        setNotifications(prev => {
          const existingIds = new Set(prev.map(n => n.id));
          const uniqueNew = newNotifications.filter(n => !existingIds.has(n.id));
          return [...prev, ...uniqueNew];
        });
      } else {
        setNotifications(newNotifications);
      }
      
      setHasMore(rows.length > limit);
      loadedRef.current = true;
    } catch (err) {
      console.error('Error fetching notifications:', err);
      if (append) toast.error('No se pudieron cargar más notificaciones');
      else setError('Error al cargar notificaciones');
    } finally {
      setLoadingMore(false);
      setLoading(false);
    }
  }, [supabase, limit, refreshUnreadCount]);

  const markAsRead = useCallback(async (notificationId: string) => {
    // Se pinta antes de que responda el servidor y se deshace si falla.
    const setRead = (isRead: boolean) => broadcast({
      update: prev => prev.map(n => (n.id === notificationId ? { ...n, is_read: isRead } : n)),
    });
    setRead(true);
    try {
      let userId = userIdRef.current;
      if (!userId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        userId = user.id;
        userIdRef.current = userId;
      }

      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', notificationId)
        .eq('user_id', userId);

      if (updateError) {
        throw updateError;
      }

      void refreshUnreadCount(userId);
    } catch (err) {
      console.error('Error marking notification as read:', err);
      setRead(false);
      toast.error('No se pudo marcar como leída');
    }
  }, [supabase, refreshUnreadCount]);

  const markAllAsRead = useCallback(async () => {
    let before: Notification[] = [];
    broadcast({ update: prev => { before = prev; return prev.map(n => ({ ...n, is_read: true })); } });
    try {
      let userId = userIdRef.current;
      if (!userId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        userId = user.id;
        userIdRef.current = userId;
      }

      const { error: updateError } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', userId)
        .eq('is_read', false);

      if (updateError) {
        throw updateError;
      }

      void refreshUnreadCount(userId);
    } catch (err) {
      console.error('Error marking all notifications as read:', err);
      const unread = new Set(before.filter(n => !n.is_read).map(n => n.id));
      broadcast({ update: prev => prev.map(n => (unread.has(n.id) ? { ...n, is_read: false } : n)) });
      toast.error('No se pudieron marcar como leídas');
    }
  }, [supabase, refreshUnreadCount]);

  const deleteNotification = useCallback(async (notificationId: string) => {
    let removed: Notification | undefined;
    broadcast({
      update: prev => {
        removed = prev.find(n => n.id === notificationId) ?? removed;
        return prev.filter(n => n.id !== notificationId);
      },
    });
    try {
      let userId = userIdRef.current;
      if (!userId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        userId = user.id;
        userIdRef.current = userId;
      }

      const { error: deleteError } = await supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId)
        .eq('user_id', userId);

      if (deleteError) {
        throw deleteError;
      }

      void refreshUnreadCount(userId);
    } catch (err) {
      console.error('Error deleting notification:', err);
      const row = removed;
      if (row) {
        broadcast({
          update: prev => (prev.some(n => n.id === row.id) ? prev : [...prev, row])
            .sort((a, b) => b.created_at.localeCompare(a.created_at)),
        });
      }
      toast.error('No se pudo eliminar la notificación');
    }
  }, [supabase, refreshUnreadCount]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loading || loadingMore) return;
    await fetchNotifications(notifications.length, true);
  }, [fetchNotifications, hasMore, loading, loadingMore, notifications.length]);

  const setupRealtimeSubscription = useCallback(() => {
    const userId = userIdRef.current;
    if (!userId) return null;

    // Realtime returns the existing channel for a repeated topic and throws when
    // callbacks are added after subscribe(), so every subscription needs its own.
    const suffix = Math.random().toString(36).slice(2);

    return supabase
      .channel(`notifications-${userId}-${suffix}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const newNotification = payload.new as Notification;
          setNotifications(prev => {
            if (prev.some(n => n.id === newNotification.id)) {
              return prev;
            }
            return [newNotification, ...prev];
          });
          setUnreadCount(prev => prev + 1);
          
          if ('Notification' in window && window.Notification.permission === 'granted') {
            new window.Notification(newNotification.title, {
              body: newNotification.message,
              icon: '/icon-192x192.png',
              tag: newNotification.id,
            });
          }
        }
      )
      .subscribe();
  }, [supabase]);

  useEffect(() => {
    let isMounted = true;
    let channel: ReturnType<typeof setupRealtimeSubscription> = null;

    const init = async () => {
      await fetchNotifications(0, false);
      if (!isMounted) return;

      channel = setupRealtimeSubscription();
    };

    init().catch(err => {
      console.error('Error subscribing to notifications:', err);
    });
    
    return () => {
      isMounted = false;
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [supabase, fetchNotifications, setupRealtimeSubscription]);

  return {
    notifications,
    unreadCount,
    loading,
    loadingMore,
    error,
    hasMore,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshNotifications: async () => { await fetchNotifications(0, false); },
    loadMore,
  };
}

// Hook para solicitar permisos de notificación del navegador
export function useNotificationPermission() {
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if ('Notification' in window) {
      setPermission(window.Notification.permission);
    }
  }, []);

  const requestPermission = useCallback(async () => {
    if (!('Notification' in window)) {
      return false;
    }

    const result = await window.Notification.requestPermission();
    setPermission(result);
    return result === 'granted';
  }, []);

  return { permission, requestPermission };
}