import os from "node:os";
import path from "node:path";
import {
  readJsonFileWithFallback,
  writeJsonFileAtomically,
} from "@seanhogg/builderforce-agents/plugin-sdk";
import { getNostrRuntime } from "./runtime.js";

const STORE_VERSION = 2;
const PROFILE_STATE_VERSION = 1;

type NostrBusState = {
  version: 2;
  /** Unix timestamp (seconds) of the last processed event */
  lastProcessedAt: number | null;
  /** Gateway startup timestamp (seconds) - events before this are old */
  gatewayStartedAt: number | null;
  /** Recent processed event IDs for overlap dedupe across restarts */
  recentEventIds: string[];
};

/** Profile publish state (separate from bus state) */
export type NostrProfileState = {
  version: 1;
  /** Unix timestamp (seconds) of last successful profile publish */
  lastPublishedAt: number | null;
  /** Event ID of the last published profile */
  lastPublishedEventId: string | null;
  /** Per-relay publish results from last attempt */
  lastPublishResults: Record<string, "ok" | "failed" | "timeout"> | null;
};

function normalizeAccountId(accountId?: string): string {
  const trimmed = accountId?.trim();
  if (!trimmed) {
    return "default";
  }
  return trimmed.replace(/[^a-z0-9._-]+/gi, "_");
}

type StateScope = { accountId?: string; env?: NodeJS.ProcessEnv };

function resolveStatePath(kind: "bus" | "profile", scope: StateScope): string {
  const stateDir = getNostrRuntime().state.resolveStateDir(scope.env ?? process.env, os.homedir);
  return path.join(stateDir, "nostr", `${kind}-state-${normalizeAccountId(scope.accountId)}.json`);
}

/** The JSON object of a state file; null when it is missing, unreadable or not an object. */
async function readStateFile(
  kind: "bus" | "profile",
  scope: StateScope,
): Promise<Record<string, unknown> | null> {
  const { value } = await readJsonFileWithFallback<unknown>(resolveStatePath(kind, scope), null);
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

export async function readNostrBusState(params: StateScope): Promise<NostrBusState | null> {
  const stored = await readStateFile("bus", params);
  // Version 1 files have no recentEventIds.
  if (stored?.version !== 1 && stored?.version !== 2) {
    return null;
  }
  const recentEventIds = stored.version === 2 ? stored.recentEventIds : [];
  return {
    version: 2,
    lastProcessedAt: numberOrNull(stored.lastProcessedAt),
    gatewayStartedAt: numberOrNull(stored.gatewayStartedAt),
    recentEventIds: Array.isArray(recentEventIds)
      ? recentEventIds.filter((x): x is string => typeof x === "string")
      : [],
  };
}

export async function writeNostrBusState(
  params: StateScope & {
    lastProcessedAt: number;
    gatewayStartedAt: number;
    recentEventIds?: string[];
  },
): Promise<void> {
  const payload: NostrBusState = {
    version: STORE_VERSION,
    lastProcessedAt: params.lastProcessedAt,
    gatewayStartedAt: params.gatewayStartedAt,
    recentEventIds: (params.recentEventIds ?? []).filter((x): x is string => typeof x === "string"),
  };
  await writeJsonFileAtomically(resolveStatePath("bus", params), payload);
}

/**
 * Determine the `since` timestamp for subscription.
 * Returns the later of: lastProcessedAt or gatewayStartedAt (both from disk),
 * falling back to `now` for fresh starts.
 */
export function computeSinceTimestamp(
  state: NostrBusState | null,
  nowSec: number = Math.floor(Date.now() / 1000),
): number {
  if (!state) {
    return nowSec;
  }

  // Use the most recent timestamp we have
  const candidates = [state.lastProcessedAt, state.gatewayStartedAt].filter(
    (t): t is number => t !== null && t > 0,
  );

  if (candidates.length === 0) {
    return nowSec;
  }
  return Math.max(...candidates);
}

// ============================================================================
// Profile State Management
// ============================================================================

export async function readNostrProfileState(params: StateScope): Promise<NostrProfileState | null> {
  const stored = await readStateFile("profile", params);
  if (stored?.version !== 1) {
    return null;
  }
  const { lastPublishedEventId, lastPublishResults } = stored;
  return {
    version: 1,
    lastPublishedAt: numberOrNull(stored.lastPublishedAt),
    lastPublishedEventId: typeof lastPublishedEventId === "string" ? lastPublishedEventId : null,
    lastPublishResults:
      lastPublishResults && typeof lastPublishResults === "object"
        ? (lastPublishResults as NostrProfileState["lastPublishResults"])
        : null,
  };
}

export async function writeNostrProfileState(
  params: StateScope & {
    lastPublishedAt: number;
    lastPublishedEventId: string;
    lastPublishResults: Record<string, "ok" | "failed" | "timeout">;
  },
): Promise<void> {
  const payload: NostrProfileState = {
    version: PROFILE_STATE_VERSION,
    lastPublishedAt: params.lastPublishedAt,
    lastPublishedEventId: params.lastPublishedEventId,
    lastPublishResults: params.lastPublishResults,
  };
  await writeJsonFileAtomically(resolveStatePath("profile", params), payload);
}
