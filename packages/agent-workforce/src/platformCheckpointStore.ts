/**
 * The workforce's checkpoint on the PLATFORM (AE-G093): a {@link WorkforceStore} over `/api/workforce/checkpoint`, so a
 * workforce can be resumed on another host. The platform holds one checkpoint per (tenant, application, environment) with a
 * `generation`: this store remembers the generation it last saw and names it on every save.
 *
 * OWNERSHIP IS LAST-STARTER-WINS. A start LOADS the checkpoint and then CLAIMS it (`claim`: a save naming the loaded generation,
 * with this start's claim token as `ownerHost`) before anything runs. A refused claim (409) refuses the start. Afterwards, a
 * save the platform refuses (409) means a newer start took the checkpoint over: this store stops saving — every later save is a
 * no-op — says so through `onError`, and calls `onLost` (the workforce stops itself). It never overwrites the new owner's state.
 *
 * Every save carries a fresh NONCE (`saveId`), which the platform stores as the checkpoint's last save id. A 409 naming OUR
 * attempt's nonce, exactly one generation ahead, is that save landing with its answer lost: that generation is adopted and the
 * save retried once. Nothing else is adopted (two tabs on one device share a stable host id; only the nonce tells their writes apart).
 *
 * A checkpoint that could not be LOADED leaves the store unable to save: with the generation unknown a save would be a
 * create-only guess, and the start is refused (the load error propagates to the host).
 */
import { callPlatform, PlatformCallError, type FetchJson } from "./fetchJson.js";
import { randomId } from "./randomId.js";
import type { WorkforceSnapshot, WorkforceStore } from "./workforce.js";

export interface PlatformCheckpointStoreOptions {
  /** The host's ONE authenticated transport (the same one agent memory uses). */
  fetchJson: FetchJson;
  applicationId: string;
  environment: string;
  /** This start's CLAIM token (`<stable host id>/<per-start id>`): the checkpoint's owner while this start holds it. */
  ownerHost: string;
  /** Told when saving stops (a newer start owns the workforce). Never swallowed. */
  onError(message: string): void;
  /** Ownership was lost on a save: the workforce must stop (called once, after `onError`). */
  onLost?(): void;
}

export interface PlatformCheckpointStore extends WorkforceStore {
  /** Take the checkpoint (a save of `snapshot` naming the loaded generation); THROWS when another start took it first. */
  claim(snapshot: WorkforceSnapshot): Promise<void>;
  /** False once a newer start took the checkpoint over (or the load failed): nothing more is saved. */
  owned(): boolean;
  /** Ownership was found lost elsewhere (a refused inbox read or advance): stop saving. */
  surrender(): void;
}

/** The message the person hears when another host owns the workforce. */
export const WORKFORCE_OWNED_ELSEWHERE = "Another host now owns this workforce's checkpoint, so this host has stopped saving to avoid overwriting it.";
/** Why a start was refused: another start claimed the checkpoint first. */
export const WORKFORCE_CLAIM_REFUSED = "Another host took over this workforce while it was starting, so this host did not start it.";

const CHECKPOINT_PATH = "/api/workforce/checkpoint";

type Conflict = { generation?: number | null; ownerHost?: string | null; lastSaveId?: string | null };
type Attempt = { ok: true; generation: number } | { ok: false; conflict: Conflict };

export function platformCheckpointStore(options: PlatformCheckpointStoreOptions): PlatformCheckpointStore {
  const path = `${CHECKPOINT_PATH}?${new URLSearchParams({ applicationId: options.applicationId, environment: options.environment }).toString()}`;
  /** The generation this host last saw; `null` = none exists (a save creates it). */
  let generation: number | null = null;
  let owned = true;

  // A transport failure can follow a committed PUT. Replay its exact body once so a conflict identifies that write.
  const saveTransport: FetchJson = async (path, init) => {
    try {
      return await options.fetchJson(path, init);
    } catch (error) {
      options.onError(`Retrying the checkpoint after losing its response: ${error instanceof Error ? error.message : String(error)}`);
      return options.fetchJson(path, init);
    }
  };

  async function put(snapshot: WorkforceSnapshot, expected: number | null, saveId: string): Promise<Attempt> {
    try {
      const answer = await callPlatform<{ generation?: unknown } | null>(saveTransport, "Saving the platform checkpoint", {
        method: "PUT", path,
        body: { expectedGeneration: expected, snapshotVersion: snapshot.version, snapshot, ownerHost: options.ownerHost, saveId },
      });
      if (typeof answer?.generation !== "number") throw new Error("The platform checkpoint save answered without a generation.");
      return { ok: true, generation: answer.generation };
    } catch (error) {
      if (error instanceof PlatformCallError && error.status === 409) return { ok: false, conflict: (error.body ?? {}) as Conflict };
      throw error;
    }
  }

  /** Save `snapshot`; true when it landed (or was our own lost response, adopted), false when a newer start owns the checkpoint. */
  async function commit(snapshot: WorkforceSnapshot): Promise<boolean> {
    const nonce = randomId("save");
    let attempt = await put(snapshot, generation, nonce);
    if (!attempt.ok && attempt.conflict.lastSaveId === nonce && typeof attempt.conflict.generation === "number" && attempt.conflict.generation === (generation ?? 0) + 1) {
      attempt = await put(snapshot, attempt.conflict.generation, randomId("save"));
    }
    if (!attempt.ok) return false;
    generation = attempt.generation;
    return true;
  }

  return {
    owned: () => owned,
    surrender: () => void (owned = false),
    async load() {
      let record: { generation?: unknown; snapshot?: unknown } | null;
      try {
        record = await callPlatform(options.fetchJson, "Loading the platform checkpoint", { method: "GET", path });
      } catch (error) {
        if (error instanceof PlatformCallError && error.status === 404) {
          generation = null;
          return undefined;
        }
        owned = false; // generation unknown: never guess a create-only save over someone's checkpoint
        throw error;
      }
      if (typeof record?.generation !== "number") {
        owned = false;
        throw new Error("The platform checkpoint answer has no generation.");
      }
      generation = record.generation;
      const snapshot = record.snapshot as WorkforceSnapshot | undefined;
      return snapshot && typeof snapshot === "object" && snapshot.version === 1 ? snapshot : undefined;
    },
    async claim(snapshot) {
      if (!owned) throw new Error("The platform checkpoint was not loaded, so this host cannot claim it.");
      if (await commit(snapshot)) return;
      owned = false;
      throw new Error(WORKFORCE_CLAIM_REFUSED);
    },
    async save(snapshot) {
      if (!owned) return;
      if (await commit(snapshot)) return;
      owned = false;
      options.onError(WORKFORCE_OWNED_ELSEWHERE);
      options.onLost?.();
    },
  };
}
