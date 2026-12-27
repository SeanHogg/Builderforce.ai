/**
 * THE editor-bound session delta: `computeSessionDelta` with the editor's repository sources (knowledge facts, git,
 * pre-images; `runDeltaHost.editorDeltaSources`) already bound. Every editor caller (the workspace MCP's `session_delta` tool,
 * the fix-turn stop hook) asks through this one factory, so none assembles the sources itself or runs without knowledge facts.
 *
 * The delta host's module graph loads lazily, on the first call, like `editorRunDelta`.
 */

import type * as vscode from "vscode";
import { hostLog } from "../host/hostLog";
import { messageOf } from "../shared/messageOf";
import type { SessionDeltaReport } from "@builderforce/agent-tools/run-delta";
import type { SessionDeltaOptions } from "./sessionDelta";

export type EditorSessionDelta = (root: string, opts?: Omit<SessionDeltaOptions, "sources">) => Promise<SessionDeltaReport>;

export function editorSessionDelta(secrets: vscode.SecretStorage): EditorSessionDelta {
  return async (root, opts = {}) => {
    const [{ computeSessionDelta }, host] = await Promise.all([import("./sessionDelta"), import("./runDeltaHost")]);
    const log = (what: string, error: unknown): void => hostLog(`[session-delta] ${what}: ${messageOf(error)}`);
    return computeSessionDelta(root, { ...opts, sources: host.editorDeltaSources(secrets, log, "session-delta") });
  };
}
