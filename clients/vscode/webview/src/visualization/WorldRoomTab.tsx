import { RoomDesignerRail, type RoomDesignerLabels, type RoomDesignerPorts } from '@builderforce/knowledge-graph-view/room-designer';
import { useRoomPalette } from '@builderforce/stage3d/palette';
import { post, request } from '../bridge/bridgeTransport';
import {
  AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_SELL, AGENT_WORLD_ROOM_UPLOAD,
  type AgentWorldRoomReply, type AgentWorldRoomUploadReply,
} from '../../../src/panels/agentWorldFrames';
import { base64Of } from '../chat/attachmentUpload';
import { useEditorLightTheme } from './useEditorLightTheme';
import type { WorldRoomState } from './useWorldRoom';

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
  sell: (design) => post(AGENT_WORLD_ROOM_SELL, { design }),
};

/** The World's Room design tab in VS Code: the same rail as the web canvas, with the editor's words and ports. */
export function WorldRoomTab({ world, labels }: { world: WorldRoomState; labels: RoomDesignerLabels }) {
  // Follows the editor's theme as it changes, not only the one it had when the tab rendered.
  const palette = useRoomPalette(useEditorLightTheme() ? 'light' : 'dark');
  return <RoomDesignerRail design={world.design} change={world.change} applyPreset={world.applyPreset} title="HQ"
    selection={world.selection} palette={palette} labels={labels} ports={VSCODE_ROOM_PORTS} />;
}
