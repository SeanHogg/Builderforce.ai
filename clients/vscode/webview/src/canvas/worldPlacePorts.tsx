import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { readLocalCreationSession } from '@/lib/pendingWork';
import type { CreationSessionDetail } from '@/lib/builderforceApi';
import { canEditSession } from '@/lib/creationSessionTypes';
import { getToken, refreshToken } from '../bridge/vscodeBridge';
import { authedFetch } from '../bridge/authedFetch';
import { VoiceMarketplaceScreen } from '../screens/VoiceMarketplaceScreen';
import { AccountPage } from '../visualization/AccountPage';
import { KnowledgePlace } from '../visualization/KnowledgePlace';
import type { HostPageProps, ObjectPlace, WorldPlacePorts } from '../visualization/useWorldPlaces';
import { holdsPrivateData } from '@builderforce/creation-canvas-contract';
import { landmarkOfSurface } from '@builderforce/knowledge-graph-view';
import { creationObjectSurface } from '@/components/creation-canvas/creationObjectSurfaces';
import { flowFromSession } from '@/components/creation-canvas/canvasBoardLoad';
import type { CreationObjectKind } from '@/components/creation-canvas/types';
import { onWorldBoardSaved, placeIdOf, useWorldBoardInterior, type WorldBoardGraph } from './useWorldBoardInterior';

function toPlace(id: string, kind: string, data: Record<string, unknown>): ObjectPlace {
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const text = data.description ?? data.text ?? data.summary;
  // The same place as on the web Canvas: the object's authoring surface's landmark (a lot, a plinth, a card…).
  const landmark = landmarkOfSurface(creationObjectSurface(kind as CreationObjectKind));
  return { id: placeIdOf(id), title, kind, landmark, ...(typeof text === 'string' && text ? { detail: text } : {}), ...(holdsPrivateData(data) ? { private: true as const } : {}) };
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
      if (!board) return { objects: [] };
      const graph: WorldBoardGraph = { nodes: board.nodes, edges: board.edges, target: { sessionId: session.id, local: true, editable: true, revision: 0 } };
      return { objects: board.nodes.map(node => toPlace(node.id, node.data.kind, node.data)), graph };
    }
    const api = authedFetch(init.baseUrl, getToken, refreshToken);
    const board = await api<CreationSessionDetail>(`/api/creation-sessions/${encodeURIComponent(session.id)}`);
    const { nodes, edges } = flowFromSession(board);
    const graph: WorldBoardGraph = { nodes, edges, target: { sessionId: session.id, local: false, editable: canEditSession(board.role), revision: board.session.canvasRevision } };
    return { objects: board.objects.map(object => toPlace(object.id, object.kind, object.content ?? object.canvasData)), graph };
  },
  onBoardSaved: onWorldBoardSaved,
  // The words the web canvas's object picker uses. A kind this build does not know has none, so it keeps its id.
  useKindName() {
    const t = useTranslations('creationCanvas');
    return useCallback((kind: string) => {
      const key = `object.${kind}` as 'object.note';
      return t.has(key) ? t(key) : kind;
    }, [t]);
  },
  // The same drill-in as the web canvas, with the same field editors. What no field editor covers is changed on the object's own canvas.
  useInterior(board, init) {
    return useWorldBoardInterior(board as WorldBoardGraph | undefined, { signedIn: init.signedIn, projectId: init.project?.id ?? null });
  },
};
