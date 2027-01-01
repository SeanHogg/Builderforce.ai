import type { Notification } from '@/lib/freelance/billing';

/** Where an alert leads, or null when it is a notice with nothing behind it. */
export function notificationHref(notification: Pick<Notification, 'kind' | 'ref'>): string | null {
  if (!notification.ref) return null;
  // Chat invites / mentions carry the chat id — deep-link into the conversation.
  if (notification.kind === 'chat_invite' || notification.kind === 'chat_mention') {
    return `/brainstorm?chat=${encodeURIComponent(notification.ref)}`;
  }
  // Alerts that carry a ready-made in-app path (e.g. audit_complete → the
  // project's diagnostics report) navigate straight there.
  return notification.ref.startsWith('/') ? notification.ref : null;
}
