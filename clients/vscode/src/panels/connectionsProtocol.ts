/** The World's Connections page: what the webview asks (`auth/connectionsPlace.ts` answers) and what it gets. No key ever travels to the webview. */
export const CONNECTIONS_HOST_MESSAGES = [
  /** Request → {@link DeviceConnections}: what this computer holds. Answers without an account or a network. */
  'connections.device',
  /** Request → {@link WorkspaceConnections}: what the workspace holds. Asked only when signed in. */
  'connections.workspace',
  /** Request `{ provider, target, key, anyway? }` → {@link SaveKeyReply}. */
  'connections.saveKey',
  /** Request `{ provider, target }` → `{ removed }`, after the editor's own confirmation. */
  'connections.remove',
  /** Request `{ provider, target }` → {@link ConnectionTestReply}. */
  'connections.test',
  /** A plan finished connecting (`{ provider }`): the host fetches what this computer needs to use it. */
  'connections.planConnected',
  /** Open the page where `provider` makes an API key. The host holds the address. */
  'connections.openKeyPage',
  /** Open the site that says how to install `agent`. */
  'connections.openAgentPage',
  /** Start `agent` in a terminal, where it signs in to the person's plan. */
  'connections.signInAgent',
] as const;
export type ConnectionsHostMessage = (typeof CONNECTIONS_HOST_MESSAGES)[number];

/** Host → webview: something the page shows has changed; it asks again. */
export const CONNECTIONS_CHANGED = 'connections.changed' as const;

/** Where a key is kept: this computer's secret store, or the workspace at BuilderForce. */
export type KeyTarget = 'device' | 'workspace';

export interface ConnectionAgent { id: string; label: string; available: boolean }

/** One provider, with every way this editor can use it. */
export interface ConnectionCard {
  id: string;
  label: string;
  keyPlaceholder: string;
  /** How its plan connects; null when it has none BuilderForce can use. */
  plan: 'paste' | 'device' | null;
  /** Where a key of this provider can be kept. */
  keyTargets: readonly KeyTarget[];
  /** This computer holds a key for it. */
  deviceKey: boolean;
  hasKeyPage: boolean;
  /** Its maker's own agent, which runs on the plan it is signed in to. */
  agent?: ConnectionAgent;
}

export interface DeviceConnections { cards: ConnectionCard[] }

export interface WorkspaceConnection { provider: string; via: 'plan' | 'key'; working: boolean }
export interface WorkspaceConnections { connections: WorkspaceConnection[]; canManage: boolean; canTest: boolean }

export type SaveKeyReply = { saved: true } | { saved: false; reason: string; canSaveAnyway: boolean };
export interface ConnectionTestReply { ok: boolean; message: string }
