/**
 * HOST → WEBVIEW: one Agent World Protocol v1 event (`@builderforce/agent-world` `ProtocolEvent`), from the host's
 * `AgentWorldHub` (`agentWorld/agentWorldHub.ts`). A panel that asks (`agentWorld.replay`) is first sent the hub's whole log, one frame per
 * event, then every new event. Paths and ranges only: no file contents, no secrets.
 */
export const AGENT_WORLD_EVENT_FRAME = 'agentWorld.event' as const;

/** WEBVIEW → HOST: the Agent World hook mounted and asks for the hub's log (then live events). Listed in `AGENT_WORLD_HOST_MESSAGES`. */
export const AGENT_WORLD_REPLAY_REQUEST = 'agentWorld.replay' as const;

/** WEBVIEW → HOST: open a replayed commit on GitHub. Carries `{ sha }` only; the host builds the URL from the workspace remote. */
export const AGENT_WORLD_OPEN_COMMIT = 'agentWorld.openCommit' as const;

/** WEBVIEW → HOST (request): the projects the shell's project switcher lists. Answered with {@link AgentWorldProjectsReply}. */
export const AGENT_WORLD_PROJECTS = 'agentWorld.projects' as const;

/** WEBVIEW → HOST: select a project from the switcher. Carries `{ id }`; the host checks it is one it listed. */
export const AGENT_WORLD_SELECT_PROJECT = 'agentWorld.selectProject' as const;

/** WEBVIEW → HOST: a library action. Carries `{ action }`, one of {@link AGENT_WORLD_LIBRARY_ACTIONS}; the host maps it to its own command. */
export const AGENT_WORLD_LIBRARY = 'agentWorld.library' as const;

/** WEBVIEW → HOST: connect an outside agent to the world. Carries `{ id }`, one of {@link AGENT_WORLD_CONNECT_IDS}; the host confirms first. */
export const AGENT_WORLD_CONNECT = 'agentWorld.connect' as const;

/** WEBVIEW → HOST: a "go" target the host owns. Carries `{ target }`; the host acts only on its own allow-list. */
export const AGENT_WORLD_GO = 'agentWorld.go' as const;

/**
 * THE WORLD'S OFFICE, the editor's part: WEBVIEW → HOST, handled by `agentWorld/worldRoomHost.ts`. The office itself is the session's
 * room object, read and saved by the session's board as on the web; the host only lends its dialogs and reads the folder's old file.
 *  - `download`: `{ design, fileName }`, saved where the person picks (save dialog).
 *  - `open` (request): a `.room.json` the person picks (open dialog), {@link AgentWorldRoomReply}.
 *  - `export`: `{ base64, fileName }`, the room as a 3D model (`.glb`), saved where the person picks (save dialog).
 *  - `folder` (request): the office an earlier version kept in the opened folder (`agentWorld/folderOffice.ts`),
 *    {@link AgentWorldFolderReply}. A file that is there and cannot be read is named in it, with the reason.
 *  - `folderSettled` (request): the person decided on this folder's office, for every session: `folder` answers `settled` from then on.
 */
export const AGENT_WORLD_ROOM_DOWNLOAD = 'agentWorld.room.download' as const;
export const AGENT_WORLD_ROOM_OPEN = 'agentWorld.room.open' as const;
export const AGENT_WORLD_ROOM_EXPORT = 'agentWorld.room.export' as const;
export const AGENT_WORLD_ROOM_FOLDER = 'agentWorld.room.folder' as const;
export const AGENT_WORLD_ROOM_FOLDER_SETTLED = 'agentWorld.room.folderSettled' as const;
export const AGENT_WORLD_ROOM_MESSAGES = [
  AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_FOLDER, AGENT_WORLD_ROOM_FOLDER_SETTLED,
] as const;

export interface AgentWorldRoomReply {
  /** Null: cancelled. */
  design: unknown | null;
}

/** What the opened folder has of an office: the World's `FolderOffice` (`@builderforce/knowledge-graph-view`), as it crosses the bridge. */
export interface AgentWorldFolderOffice {
  choices: readonly { kind: 'office' | 'withEdits' | 'before'; design: unknown }[];
  unread: readonly { file: string; reason: string }[];
  settled: boolean;
}
export interface AgentWorldFolderReply {
  /** Null: the folder has none. */
  office: AgentWorldFolderOffice | null;
}

export const AGENT_WORLD_LIBRARY_ACTIONS = ['open', 'new', 'share', 'workspace'] as const;
export type AgentWorldLibraryAction = (typeof AGENT_WORLD_LIBRARY_ACTIONS)[number];

export const AGENT_WORLD_CONNECT_IDS = ['claude-code', 'mcp'] as const;
export type AgentWorldConnectId = (typeof AGENT_WORLD_CONNECT_IDS)[number];

/** Only these exact destinations may cross the bridge. */
export const AGENT_WORLD_HOST_GO_TARGETS = {
  'insights:health': 'health', 'place:card:prd': 'board', 'place:card:idea': 'board', 'panel:board': 'board',
} as const;
export function worldGoPlace(target: unknown) {
  return typeof target === 'string' && Object.hasOwn(AGENT_WORLD_HOST_GO_TARGETS, target)
    ? AGENT_WORLD_HOST_GO_TARGETS[target as keyof typeof AGENT_WORLD_HOST_GO_TARGETS] : undefined;
}

export const AGENT_WORLD_LOG_LIMIT = 1000;

export interface AgentWorldProject {
  id: string;
  title: string;
  current: boolean;
}

export interface AgentWorldProjectsReply {
  projects: AgentWorldProject[];
}

/**
 * The envelope every event carries. The full union (`ProtocolEvent`) lives in `@builderforce/agent-world`; this file is
 * compiled by the webview too, where that source-only package is not part of this graph, so the frame names the shape
 * structurally and the Agent World surface narrows it with the package's own `isProtocolEvent`.
 */
export interface AgentWorldWireEvent {
  v: 1;
  seq: number;
  ts: number;
  stream?: string;
  type: string;
  [field: string]: unknown;
}

export interface AgentWorldEventFrame {
  type: typeof AGENT_WORLD_EVENT_FRAME;
  event: AgentWorldWireEvent;
  /** Set on frames answering `agentWorld.replay`: history, not live activity (a panel must not auto-swap on it). */
  replayed?: true;
}
