import { useCallback, useMemo, useRef } from 'react';
import { RoomDesignerRail, type RoomBindingLists, type RoomDesignerLabels, type RoomDesignerPorts, type RoomSurroundings } from '@builderforce/knowledge-graph-view/room-designer';
import { useRoomPalette } from '@builderforce/stage3d/palette';
import { post, request } from '../bridge/bridgeTransport';
import {
  AGENT_WORLD_ROOM_BINDINGS, AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_SELL, AGENT_WORLD_ROOM_UPLOAD,
  type AgentWorldRoomBindingsReply, type AgentWorldRoomReply, type AgentWorldRoomUploadReply,
} from '../../../src/panels/agentWorldFrames';
import { runKeyOfAgent } from '../../../src/agentWorld/agentRunKey';
import { base64Of } from '../chat/attachmentUpload';
import { useEditorLightTheme } from './useEditorLightTheme';
import type { WorldRoomState } from './useWorldRoom';
import type { WorldPlaceRow } from './worldPlaceRows';

/**
 * The VS Code World's half of the ONE Room designer's ports: everything that leaves the page goes to the host
 * (`agentWorld/worldRoomHost.ts`), which uses VS Code's own dialogs and the account. A failed upload is reported by the host
 * (it shows the person's sentence) and answers no URL, so the rail says the upload did not go through.
 */
export const VSCODE_ROOM_PORTS: RoomDesignerPorts = {
  upload: async (file) => {
    try {
      const reply = await request<AgentWorldRoomUploadReply>(AGENT_WORLD_ROOM_UPLOAD, { name: file.name, mime: file.type || 'application/octet-stream', base64: await base64Of(file) });
      return reply.url;
    } catch (error) {
      console.warn('[agent world] the upload did not reach the editor', error);
      return null;
    }
  },
  download: (design, fileName) => post(AGENT_WORLD_ROOM_DOWNLOAD, { design, fileName }),
  openDesign: async () => (await request<AgentWorldRoomReply>(AGENT_WORLD_ROOM_OPEN)).design,
  saveFile: (data, fileName) => {
    base64Of(new Blob([data])).then((base64) => post(AGENT_WORLD_ROOM_EXPORT, { base64, fileName }))
      .catch((error: unknown) => {
        console.error('[agent world] the exported 3D model did not reach the editor', error);
        // Without the file: the host then tells the person that nothing was saved.
        post(AGENT_WORLD_ROOM_EXPORT, { fileName });
      });
  },
  sell: (design) => post(AGENT_WORLD_ROOM_SELL, { design }),
};

interface WorldAgent { id: string; name?: string; role?: string }

/** A sub-agent lives as long as its one task: nothing is kept for it. */
const keepsAPlace = ({ id }: WorldAgent): boolean => (runKeyOfAgent(id) ?? 1) > 0;

/** The account's lists, with the agents that are in the World now first: those ids are the ones that come to stand at the piece. */
export function withWorldAgents({ choices, incomplete }: AgentWorldRoomBindingsReply, agents: readonly WorldAgent[]): RoomBindingLists {
  const here = agents.filter(keepsAPlace).map(({ id, name, role }) => ({ id, name: name ?? role ?? id }));
  const ids = new Set(here.map(({ id }) => id));
  return { choices: { ...choices, agent: [...here, ...choices.agent.filter(({ id }) => !ids.has(id))] }, incomplete };
}

/** Asked when a piece is picked. The same function between renders, whoever is in the World by then. */
function useRoomBindingLists(agents: readonly WorldAgent[]): NonNullable<RoomDesignerPorts['bindings']> {
  const now = useRef(agents);
  now.current = agents;
  return useCallback(async () => withWorldAgents(await request<AgentWorldRoomBindingsReply>(AGENT_WORLD_ROOM_BINDINGS), now.current), []);
}

/** The World's Room design tab in VS Code: the same rail as the web canvas, with the editor's words and ports. */
export function WorldRoomTab({ world, labels, agents, places }: {
  world: WorldRoomState;
  labels: RoomDesignerLabels;
  /** The agents in the World, by the names it shows. */
  agents: readonly WorldAgent[];
  /** What stands around the office, for an export of the whole World. */
  places: readonly WorldPlaceRow[];
}) {
  // Follows the editor's theme as it changes, not only the one it had when the tab rendered.
  const palette = useRoomPalette(useEditorLightTheme() ? 'light' : 'dark');
  const bindings = useRoomBindingLists(agents);
  const { readModel } = world.room;
  const ports = useMemo<RoomDesignerPorts>(() => ({ ...VSCODE_ROOM_PORTS, bindings, ...(readModel ? { readModel } : {}) }), [bindings, readModel]);
  const surroundings = useMemo<RoomSurroundings>(() => ({ places, privateIds: new Set(places.filter((place) => place.private).map(({ id }) => id)) }), [places]);
  return <RoomDesignerRail design={world.design} unavailable={world.unavailable} change={world.change} applyPreset={world.applyPreset} title="HQ"
    previous={world.previous} selection={world.selection} surroundings={surroundings} palette={palette} labels={labels} ports={ports} />;
}
