import { readLocalCreationSession } from '@/lib/pendingWork';
import type { CreationSessionDetail } from '@/lib/builderforceApi';
import { getToken, refreshToken } from '../bridge/vscodeBridge';
import { authedFetch } from '../bridge/authedFetch';
import { VoiceMarketplaceScreen } from '../screens/VoiceMarketplaceScreen';
import { AccountPage } from '../visualization/AccountPage';
import { KnowledgePlace } from '../visualization/KnowledgePlace';
import type { HostPageProps, ObjectPlace, WorldPlacePorts } from '../visualization/useWorldPlaces';
import { landmarkOfSurface } from '@builderforce/knowledge-graph-view';
import { creationObjectSurface } from '@/components/creation-canvas/creationObjectSurfaces';
import type { CreationObjectKind } from '@/components/creation-canvas/types';

function toPlace(id: string, kind: string, data: Record<string, unknown>): ObjectPlace {
  const title = typeof data.title === 'string' && data.title || kind;
  const text = data.description ?? data.text ?? data.summary;
  // The same place as on the web Canvas: the object's authoring surface's landmark (a lot, a plinth, a card…).
  const landmark = landmarkOfSurface(creationObjectSurface(kind as CreationObjectKind));
  return { id: `canvas:${id}`, title, kind, landmark, ...(typeof text === 'string' && text ? { detail: text } : {}) };
}

/** The voice marketplace, as a place in the World. */
function MarketplacePlace({ init }: HostPageProps) {
  return <div className="bf-world-page"><AccountPage init={init}><VoiceMarketplaceScreen key={init.tenantId} /></AccountPage></div>;
}

export const worldPlacePorts: WorldPlacePorts = {
  hostPages: { knowledge: KnowledgePlace, marketplace: MarketplacePlace },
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
