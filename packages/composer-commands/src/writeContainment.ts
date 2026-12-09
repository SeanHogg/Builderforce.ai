/**
 * The pure half of the ONE write-containment contract every composer-command write passes (`/starter-kit`,
 * `/manifest init`): a file is written only when it lies inside an open workspace folder and no component of its
 * path is a symbolic link. The CHECK needs a file system, so it lives with the port that has one (VS Code:
 * `writeContainmentFs.ts` over `node:fs`); what is shared is the shapes and the wording: a refused path is
 * answered with an error that names it — never skipped silently.
 */
import type { ComposerReply } from "@seanhogg/builderforce-brain-embedded/composerCommands";
import type { ComposerCommandText } from "./labels";

export type WriteRefusalReason = "symlink" | "outside-folder";

export interface WriteRefusal {
  /** The absolute path that was refused. */
  file: string;
  reason: WriteRefusalReason;
}

/** Thrown by a port's `writeText` for a refused path; the dispatch words it (`writeRefusedMapper`). */
export class WriteRefusedError extends Error {
  constructor(readonly refusals: readonly WriteRefusal[]) {
    super(`refused to write ${refusals.map((refusal) => `${refusal.file} (${refusal.reason})`).join(", ")}`);
    this.name = "WriteRefusedError";
  }
}

/** The reply for refused writes: every refused path, named. */
export function writeRefusedReply(text: Pick<ComposerCommandText, "writeRefused">, refusals: readonly WriteRefusal[]): ComposerReply {
  return { kind: "text", tone: "error", lines: [text.writeRefused(refusals.map((refusal) => refusal.file))] };
}

/**
 * The dispatch's `mapError` for every host: a write the containment check refused at write time is worded,
 * naming the path; any other throw is left to the dispatch's generic failure reply.
 */
export function writeRefusedMapper(text: Pick<ComposerCommandText, "writeRefused">): (error: unknown, id: string) => ComposerReply | undefined {
  return (error) => (error instanceof WriteRefusedError ? writeRefusedReply(text, error.refusals) : undefined);
}
