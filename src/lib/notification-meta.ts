import { ArrowBigUp, Ban, CheckCircle, Flag, MessageCircle, Reply, Users, XCircle, type LucideIcon } from 'lucide-react'
import type { Notification, NotificationType } from '@/types/notifications'

export const notificationIcons: Record<NotificationType, LucideIcon> = {
  upvote: ArrowBigUp,
  comment: MessageCircle,
  reply: Reply,
  ban: Ban,
  unban: CheckCircle,
  moderation_request: Flag,
  moderation_approved: CheckCircle,
  moderation_rejected: XCircle,
  group_request: Users,
}

/** Página a la que lleva una notificación, si lleva a alguna. */
export function notificationHref(notification: Notification): string | null {
  if (notification.type === 'group_request') return '/admin/group-requests'
  if (!notification.post_id) return null
  return notification.comment_id
    ? `/post/${notification.post_id}?comment=${notification.comment_id}`
    : `/post/${notification.post_id}`
}
