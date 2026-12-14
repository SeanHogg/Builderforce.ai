import { readLocalCreationSession } from '@/lib/pendingWork';
import type { CreationSessionDetail } from '@/lib/builderforceApi';
import { getToken, refreshToken } from '../bridge/vscodeBridge';
import { authedFetch } from '../bridge/authedFetch';
import type { ObjectPlace, WorldPlacePorts } from '../visualization/useWorldPlaces';

function toPlace(id: string, kind: string, data: Record<string, unknown>): ObjectPlace {
  const title = typeof data.title === 'string' && data.title || kind;
  const text = data.description ?? data.text ?? data.summary;
  return { id: `canvas:${id}`, title, kind, ...(typeof text === 'string' && text ? { detail: text } : {}) };
}

export const worldPlacePorts: WorldPlacePorts = {
  async loadObjects(init, session) {
    if (session.durable === false) {
      const board = await readLocalCreationSession(session.id);
      return board?.nodes.map(node => toPlace(node.id, node.data.kind, node.data)) ?? [];
    }
    const api = authedFetch(init.baseUrl, getToken, refreshToken);
    const board = await api<CreationSessionDetail>(`/api/creation-sessions/${encodeURIComponent(session.id)}`);
    return board.objects.map(object => toPlace(object.id, object.kind, object.content ?? object.canvasData));
  },
};
