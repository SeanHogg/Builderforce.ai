/** Tells that a whole session changed, over the session's room and the public lists' cache. */
import type { SessionNews } from '../../application/creation/sessionWorkPorts';
import type { Env } from '../../env';
import { bumpPublicCanvasVersion } from '../cache/readThroughCache';
import { broadcastRoom, creationSessionRoomName } from './broadcastRoom';

export const createSessionNews = (env: Env): SessionNews => ({
  async changed({ id, tenantId, revision }) {
    await Promise.all([
      broadcastRoom(env.SESSION_ROOM, creationSessionRoomName(tenantId, id), JSON.stringify({ type: 'canvas.changed', revision })),
      bumpPublicCanvasVersion(env, tenantId),
    ]);
  },
});
