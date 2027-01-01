import type { HostOffice } from '@builderforce/knowledge-graph-view';
import { runKeyOfAgent } from '../../../src/agentWorld/agentRunKey';
import {
  AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_FOLDER, AGENT_WORLD_ROOM_FOLDER_SETTLED, AGENT_WORLD_ROOM_OPEN,
  type AgentWorldFolderReply, type AgentWorldRoomReply,
} from '../../../src/panels/agentWorldFrames';
import { post, request } from '../bridge/bridgeTransport';
import { base64Of } from '../chat/attachmentUpload';

/**
 * What the editor adds to the session's office (`agentWorld/worldRoomHost.ts` answers): its save and open dialogs, its own agents,
 * and the office an earlier version kept in the opened folder. The office itself is the board's, as on the web.
 */
export const hostOffice: HostOffice = {
  files: {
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
  },
  // A sub-agent lives as long as its one task: nothing is kept for it.
  keepsAPlace: (agentId) => (runKeyOfAgent(agentId) ?? 1) > 0,
  readFolder: async () => (await request<AgentWorldFolderReply>(AGENT_WORLD_ROOM_FOLDER)).office,
  settleFolder: async () => { await request(AGENT_WORLD_ROOM_FOLDER_SETTLED); },
};
