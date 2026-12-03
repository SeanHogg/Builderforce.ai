/**
 * The crash outcome at activation (AE-G077): every `l3InFlight.<root>` sentinel the workspace state still holds belongs to a pass
 * the PREVIOUS extension host died in (a clean shutdown clears them, `clearL3InFlight`). Each is
 *
 *   - noted as a host that stopped (`review/hostStopped.ts`), so a review run record that host left `running` reads back as
 *     `interrupted` with the cause `host-stopped` (`reviewRunStore.ts`), and
 *   - converted to a quarantine entry (`L3CrashGuard.adoptLeftover`: the `l3Quarantine.<root>` record and the `l3Quarantined`
 *     list) before any pass of this session can `begin` over it.
 *
 * Runs once per session, from `registerKnowledgeCommands`, after the workspace state is configured.
 */

import { l3CrashGuard, l3InFlightKey, type L3GuardMemento, type L3GuardSeams, type L3InFlight } from "./l3CrashGuard";
import { noteHostStopped } from "./review/hostStopped";
import { journal } from "./knowledgeJournal";
import { messageOf } from "../shared/messageOf";

const PREFIX = l3InFlightKey("");

/** The root ids whose sentinel is left, with when their pass started (absent when the sentinel does not say, as a numeric time). */
export function leftoverSentinels(memento: L3GuardMemento): Array<{ rootId: string; startedAt?: number }> {
  return (memento.keys?.() ?? []).flatMap((key) => {
    if (!key.startsWith(PREFIX)) return [];
    const left = memento.get<L3InFlight>(key);
    return left && typeof left === "object" ? [{ rootId: key.slice(PREFIX.length), ...(typeof left.startedAt === "number" ? { startedAt: left.startedAt } : {}) }] : [];
  });
}

/**
 * Converts every leftover sentinel; returns the root ids converted. Never rejects: a sentinel that cannot be converted is told to
 * `onError` (default: the diagnostic journal), never skipped silently.
 */
export async function recoverLeftoverSentinels(
  memento: L3GuardMemento, seams?: L3GuardSeams,
  onError: (rootId: string, error: unknown) => void = (rootId, error) => journal("l3-recovery", { rootId, error: messageOf(error) }),
): Promise<string[]> {
  const left = leftoverSentinels(memento);
  // Noted first, all of them: the quarantine below clears the sentinel the run store's decision comes from. A sentinel with no
  // numeric start time is not noted (a time of 0 would match every run of the root): it is still quarantined below.
  for (const { rootId, startedAt } of left) if (startedAt !== undefined) noteHostStopped(rootId, startedAt);
  await Promise.all(left.map(async ({ rootId }) => {
    try {
      await l3CrashGuard(rootId, seams).adoptLeftover();
    } catch (error) {
      onError(rootId, error); // a throw before the promise exists (the guard's own state) is reported the same way
    }
  }));
  return left.map((l) => l.rootId);
}
