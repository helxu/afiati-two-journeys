import {
  intValue,
  parsePagination,
} from '../util.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  unreadNotificationCount,
} from '../security.js';

export const notificationRoutes = [
  {
    method: 'GET',
    path: '/api/notifications',
    auth: true,
    async handler({ db, user, url, send }) {
      const unreadOnly = url.searchParams.get('unread') === '1';
      const { limit } = parsePagination(url, { defaultLimit: 50, maxLimit: 100 });
      const data = await listNotifications(db, user.id, { unreadOnly, limit });
      return send(200, {
        data,
        unread: await unreadNotificationCount(db, user.id),
      });
    },
  },
  {
    method: 'GET',
    path: '/api/notifications/unread-count',
    auth: true,
    async handler({ db, user, send }) {
      return send(200, { unread: await unreadNotificationCount(db, user.id) });
    },
  },
  {
    method: 'POST',
    path: '/api/notifications/:id/read',
    auth: true,
    async handler({ db, user, params, send }) {
      const id = intValue(params.id, 'id', { min: 1 });
      const changed = await markNotificationRead(db, user.id, id);
      return send(200, { ok: true, changed, unread: await unreadNotificationCount(db, user.id) });
    },
  },
  {
    method: 'POST',
    path: '/api/notifications/read-all',
    auth: true,
    async handler({ db, user, send }) {
      const changed = await markAllNotificationsRead(db, user.id);
      return send(200, { ok: true, changed, unread: 0 });
    },
  },
];
