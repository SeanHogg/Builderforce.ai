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
 * THE WORLD ROOM (the HQ room the person designs in Design mode, mockup M:773/M:859): WEBVIEW → HOST, handled by
 * `agentWorld/worldRoomHost.ts`. The design lives in the workspace at `.builderforce/hq.room.json` (a building: `hq.room.v3.json`),
 * the same `.room.json` the web canvas downloads and uploads.
 *  - `read` (request): the stored design, {@link AgentWorldRoomReply}. After a refused save it carries `{ made }`, the room as it is on
 *    screen, which is kept as the unsaved edit.
 *  - `draft`: `{ design, before? }`, each edit at once, in memory only: what the host saves when the World closes before its `write`.
 *  - `write` (request): `{ design, before?, keep?, applied? }`, the whole design after an edit (the webview debounces). `before`: the room it replaces,
 *    stored first so the way back is never lost (null: forget the one that is kept). `keep`: an edit that is not saved is kept, for the
 *    next `read` to hand back. `applied`: the design holds the edit that was offered, which is kept until this save is through.
 *    Answered {@link AgentWorldRoomSaveReply}.
 *  - `forget` (request): the person discarded the edit that was offered. Answered {@link AgentWorldRoomForgetReply}.
 *  - `download`: `{ design, fileName }`, saved where the person picks (save dialog).
 *  - `open` (request): a `.room.json` the person picks (open dialog), `{ design: unknown | null }` (null: cancelled).
 *  - `upload` (request): `{ name, mime, base64 }`, a model or picture stored in the account, `{ url: string | null }`.
 *  - `export`: `{ base64, fileName }`, the room as a 3D model (`.glb`), saved where the person picks (save dialog).
 *  - `bindings` (request): the people, agents, meetings and sessions a piece can belong to, {@link AgentWorldRoomBindingsReply}.
 *  - `sell`: list the room in the marketplace (signed out ⇒ the sign-in prompt).
 */
export const AGENT_WORLD_ROOM_READ = 'agentWorld.room.read' as const;
export const AGENT_WORLD_ROOM_WRITE = 'agentWorld.room.write' as const;
export const AGENT_WORLD_ROOM_DRAFT = 'agentWorld.room.draft' as const;
export const AGENT_WORLD_ROOM_FORGET = 'agentWorld.room.forget' as const;
export const AGENT_WORLD_ROOM_DOWNLOAD = 'agentWorld.room.download' as const;
export const AGENT_WORLD_ROOM_OPEN = 'agentWorld.room.open' as const;
export const AGENT_WORLD_ROOM_UPLOAD = 'agentWorld.room.upload' as const;
export const AGENT_WORLD_ROOM_EXPORT = 'agentWorld.room.export' as const;
export const AGENT_WORLD_ROOM_BINDINGS = 'agentWorld.room.bindings' as const;
export const AGENT_WORLD_ROOM_SELL = 'agentWorld.room.sell' as const;
export const AGENT_WORLD_ROOM_MESSAGES = [
  AGENT_WORLD_ROOM_READ, AGENT_WORLD_ROOM_DRAFT, AGENT_WORLD_ROOM_WRITE, AGENT_WORLD_ROOM_FORGET, AGENT_WORLD_ROOM_DOWNLOAD, AGENT_WORLD_ROOM_OPEN, AGENT_WORLD_ROOM_UPLOAD,
  AGENT_WORLD_ROOM_EXPORT, AGENT_WORLD_ROOM_BINDINGS, AGENT_WORLD_ROOM_SELL,
] as const;

/** The workspace file the World's HQ room is kept in. Every released extension reads and writes it. */
export const WORLD_ROOM_FILE = '.builderforce/hq.room.json' as const;
/** The file of a room that needs schema 3. Extensions that would lose its levels do not know this name. When it is there, it is the room. */
export const WORLD_ROOM_STRUCTURE_FILE = '.builderforce/hq.room.v3.json' as const;
/** The room as it was before a file replaced it, beside it: what the designer's Undo brings back. */
export const WORLD_ROOM_BEFORE_FILE = '.builderforce/hq.room.before.json' as const;
/** The person's own edit that was not saved, until they decide on it (further ones: `.2.json` and on). In the cache folder: it is theirs, not the repository's. */
export const WORLD_ROOM_UNSAVED_FILE = '.builderforce/cache/hq.room.unsaved.json' as const;

/** An edit that was not saved: the room it was made on, and what it made of it. */
export interface UnsavedRoomEdit<Design = unknown> {
  on: Design;
  made: Design;
}

export interface AgentWorldRoomReply {
  design: unknown | null;
  /** `read` only: the room a file replaced, while it is kept. */
  before?: unknown;
  /** `read` only: the edit that was not saved, also when the World was closed since. */
  unsaved?: UnsavedRoomEdit;
}

/** The host tells the person itself when a save did not go through. */
export interface AgentWorldRoomSaveReply {
  /** Nothing was saved: another window or a pull changed the stored room, or it cannot be read. Read it again and show that. */
  reload: boolean;
  /** After an applied edit was saved: the next one that is kept. */
  unsaved?: UnsavedRoomEdit;
}

export interface AgentWorldRoomForgetReply {
  /** The next edit that is kept. */
  unsaved?: UnsavedRoomEdit;
}

export interface AgentWorldRoomUploadReply {
  url: string | null;
}

export interface AgentWorldRoomBindingsReply {
  choices: Record<'person' | 'agent' | 'meeting' | 'session', { id: string; name: string }[]>;
  /** One of the lists could not be read; the others are whole. */
  incomplete: boolean;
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
