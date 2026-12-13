/**
 * The files THIS chat's own runs already changed, for the context pack's "pre-existing dirt vs
 * this chat's edits" split (`contextPack/partitionDirty.ts`). Read from the local change-set
 * records through the one reader the Changes pill uses (`readLocalChatChangedFiles`).
 *
 * A failed read is REPORTED and answers `undefined` — the pack then renders as it always did
 * (every dirty file called pre-existing); a run never waits on, or fails with, this read.
 */

import type { EntityScope, LocalFirstStore } from "@builderforce/local-first";
import { withinMsOrThrow } from "@builderforce/prefetch";
import { readLocalChatChangedEntries } from "../chat/chatChangedFiles";
import { qualifyDirtyPath } from "../contextPack/partitionDirty";
import { messageOf } from "../shared/messageOf";

export interface ChatTouchedPathsDeps {
  store: LocalFirstStore;
  /** The local client id of a run's chat (`LocalChatIdentity.clientIdFor`). */
  clientIdFor(chatId: number): Promise<string | null | undefined>;
  scope(): EntityScope | undefined;
  log(line: string): void;
}

export type ChatTouchedPathsReader = (chatId: number | undefined) => Promise<readonly string[] | undefined>;

export function chatTouchedPathsReader(deps: ChatTouchedPathsDeps): ChatTouchedPathsReader {
  return async (chatId) => {
    if (chatId === undefined) return undefined;
    try {
      const ref = await deps.clientIdFor(chatId);
      if (!ref) return undefined;
      const result = await readLocalChatChangedEntries(deps.store, ref, deps.scope());
      // Repo-qualified (`qualifyDirtyPath`): the pack compares them per checkout.
      return result.found ? result.entries.map((entry) => qualifyDirtyPath(entry.repoKey, entry.path)) : undefined;
    } catch (error) {
      deps.log(`[context pack] the chat's own changed files could not be read; every dirty file is called pre-existing: ${messageOf(error)}`);
      return undefined;
    }
  };
}

/**
 * The chat's own changed files, bounded by the context pack's deadline like every other pre-turn part: a store that never
 * answers costs the pack its own-vs-pre-existing split (an empty set), never the run its start. The late read is REPORTED.
 */
export async function boundedTouchedPaths(
  read: ChatTouchedPathsReader,
  chatId: number | undefined,
  deadlineMs: number,
  log: (line: string) => void,
): Promise<readonly string[] | undefined> {
  try {
    return await withinMsOrThrow(read(chatId), deadlineMs, () => new Error(`no answer within ${deadlineMs} ms`));
  } catch (error) {
    log(`[context pack] the chat's own changed files were not read in time; every dirty file is called pre-existing: ${messageOf(error)}`);
    return [];
  }
}
