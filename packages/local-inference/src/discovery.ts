/**
 * The native `bfi` engine (`bfi serve`) announces where it listens — this reads that
 * announcement. Parse only: READING the file is the host's job (Node `fs` in the editor;
 * a browser extension has no disk and relies on the probe instead).
 *
 * `bfi serve` binds Ollama's port 11434 and walks upward when it is taken, so a fixed
 * default would be wrong exactly when both are installed. After binding it writes
 * `~/.builderforce/bfi.json` = `{ port, pid, version, token }` (user-only perms; path
 * overridable with `BFI_DISCOVERY`) and withdraws it on exit — see
 * `builderforce-inference/crates/bfi-server/src/discovery.rs`. This file is the only
 * discovery source: a bare `bfi serve` is found here, with no other app to publish it.
 */

import type { LocalEndpoint } from './runtimes.js';

/** Path of the announcement under the user's home directory. */
export const BFI_DISCOVERY_RELATIVE_PATH = '.builderforce/bfi.json';
/** Env var that overrides the announcement's full path (same name `bfi` reads). */
export const BFI_DISCOVERY_ENV = 'BFI_DISCOVERY';

/** A parsed `bfi.json`: the endpoint, its port, and the pid of the server that wrote it. */
export interface BfiAnnouncement {
  endpoint: LocalEndpoint;
  port: number;
  /** The `bfi serve` process; absent in an announcement that carries none. */
  pid?: number;
}

/**
 * The announcement a parsed `bfi.json` holds, or null when it is not one. Loopback only —
 * the file carries no host, and `bfi serve` binds `127.0.0.1` unless told otherwise. An
 * empty `token` means the server was started without `--api-key`. The ONE parser of the
 * file: {@link parseBfiDiscovery} is its endpoint view.
 */
export function parseBfiAnnouncement(raw: unknown): BfiAnnouncement | null {
  if (!raw || typeof raw !== 'object') return null;
  const { port, token, pid } = raw as { port?: unknown; token?: unknown; pid?: unknown };
  if (typeof port !== 'number' || !Number.isInteger(port) || port <= 0 || port > 65_535) return null;
  const bearer = typeof token === 'string' ? token.trim() : '';
  const endpoint: LocalEndpoint = { baseUrl: `http://127.0.0.1:${port}`, ...(bearer ? { token: bearer } : {}) };
  return { endpoint, port, ...(typeof pid === 'number' && Number.isInteger(pid) && pid > 0 ? { pid } : {}) };
}

/** The endpoint a parsed `bfi.json` names, or null when it is not one. */
export function parseBfiDiscovery(raw: unknown): LocalEndpoint | null {
  return parseBfiAnnouncement(raw)?.endpoint ?? null;
}

/** Native connectors publish one private announcement per editor process. */
export const WEBLLM_HOSTS_RELATIVE_PATH = '.builderforce/webllm-hosts';
