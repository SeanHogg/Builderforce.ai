import {
  createAsyncLock,
  pruneExpiredPending,
  readJsonFile,
  resolvePairingPaths,
  writeJsonAtomic,
} from "./pairing-files.js";

const PENDING_TTL_MS = 5 * 60 * 1000;

export type PairingState<TPending, TPaired> = {
  pendingById: Record<string, TPending>;
  /** Keyed by the paired device / node id. */
  pairedById: Record<string, TPaired>;
};

/** The pending / paired JSON files of one pairing kind (`subdir` of the state dir) and the lock that guards them. */
export function createPairingStateStore<
  TPending extends { ts: number },
  TPaired extends { approvedAtMs: number },
>(subdir: string) {
  async function loadState(baseDir?: string): Promise<PairingState<TPending, TPaired>> {
    const { pendingPath, pairedPath } = resolvePairingPaths(baseDir, subdir);
    const [pending, paired] = await Promise.all([
      readJsonFile<Record<string, TPending>>(pendingPath),
      readJsonFile<Record<string, TPaired>>(pairedPath),
    ]);
    const state: PairingState<TPending, TPaired> = {
      pendingById: pending ?? {},
      pairedById: paired ?? {},
    };
    pruneExpiredPending(state.pendingById, Date.now(), PENDING_TTL_MS);
    return state;
  }

  async function persistState(state: PairingState<TPending, TPaired>, baseDir?: string) {
    const { pendingPath, pairedPath } = resolvePairingPaths(baseDir, subdir);
    await Promise.all([
      writeJsonAtomic(pendingPath, state.pendingById),
      writeJsonAtomic(pairedPath, state.pairedById),
    ]);
  }

  /** Newest first. */
  async function listPairing(
    baseDir?: string,
  ): Promise<{ pending: TPending[]; paired: TPaired[] }> {
    const state = await loadState(baseDir);
    return {
      pending: Object.values(state.pendingById).toSorted((a, b) => b.ts - a.ts),
      paired: Object.values(state.pairedById).toSorted((a, b) => b.approvedAtMs - a.approvedAtMs),
    };
  }

  return { withLock: createAsyncLock(), loadState, persistState, listPairing };
}
