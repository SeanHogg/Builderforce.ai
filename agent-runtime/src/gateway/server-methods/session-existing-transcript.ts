import fs from "node:fs";
import type { SessionEntry } from "../../config/sessions.js";
import { resolveSessionTranscriptCandidates } from "../session-utils.js";

/** The transcript file a store entry points at, or undefined when none exists on disk. */
export function resolveExistingTranscript(params: {
  entry: SessionEntry;
  storePath: string;
  agentId: string;
}): string | undefined {
  if (params.entry.sessionId) {
    return resolveSessionTranscriptCandidates(
      params.entry.sessionId,
      params.storePath,
      params.entry.sessionFile,
      params.agentId,
    ).find((candidate) => fs.existsSync(candidate));
  }
  const sessionFile = params.entry.sessionFile?.trim();
  if (sessionFile && fs.existsSync(sessionFile)) {
    return sessionFile;
  }
  return undefined;
}
