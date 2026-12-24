/**
 * Starting and stopping the local model server (`bfi serve`) for other tools on this
 * machine. `vscode`-free — every effect is injected — so ownership is unit tested.
 *
 * OWNERSHIP: this module only ever stops the process it spawned, through that child's
 * own handle. It never kills by a pid read from the discovery file, so a server the
 * person started themselves (or Synapse, the desktop app, started) is never touched: Stop
 * reports it instead, and Start reuses it.
 *
 * The port is never chosen here: `bfi serve` starts at its default and walks upward when
 * the port is taken, then announces the real port in `~/.builderforce/bfi.json`, which is
 * read through the gateway's one discovery reader.
 */
import type { BfiAnnouncement } from "@seanhogg/builderforce-local-inference";

/** The spawned process, as this module sees it. */
export interface ServerChild {
  readonly pid: number | undefined;
  /** Ask the process to exit. */
  kill(): void;
  /** Set once the process exited or could not be started (`error` for a spawn failure). */
  exited(): { code: number | null; error?: string } | undefined;
  /** The last lines it wrote to stderr — the reason when it dies before announcing. */
  stderrTail(): string;
}

export interface LocalServerDeps {
  resolveBinary(): Promise<string | undefined>;
  /** Spawn `binary args`; throwing is a start failure. */
  spawn(binary: string, args: readonly string[]): ServerChild;
  /** The current discovery file, through the gateway's reader. */
  readAnnouncement(): BfiAnnouncement | null;
  /** Whether a process with this pid is running (signal 0). */
  isAlive(pid: number): boolean;
  sleep(ms: number): Promise<void>;
  now(): number;
  /** How long a fresh server has to announce itself. */
  announceTimeoutMs?: number;
}

export type StartResult =
  | { kind: "no-binary" }
  /** A server is up. `owned` — this editor started it (and stops it on exit). */
  | { kind: "running"; port: number; owned: boolean; started: boolean }
  /** Stop was asked for while this start was still under way: not a failure. */
  | { kind: "stopped" }
  | { kind: "failed"; error: string };

export type StopResult =
  | { kind: "stopped" }
  | { kind: "not-running" }
  /** A server this editor did not start is running; it was left alone. */
  | { kind: "foreign"; pid?: number };

export interface LocalServerControl {
  start(): Promise<StartResult>;
  stop(): StopResult;
  /** Deactivate: stop the server only when this editor started it. */
  dispose(): void;
}

const DEFAULT_ANNOUNCE_TIMEOUT_MS = 20_000;
const POLL_MS = 250;
export const SERVE_ARGS: readonly string[] = ["serve"];

/** An announcement whose server is still up (one without a pid is taken at its word). */
function liveAnnouncement(deps: LocalServerDeps): BfiAnnouncement | null {
  const announcement = deps.readAnnouncement();
  if (!announcement) return null;
  return announcement.pid === undefined || deps.isAlive(announcement.pid) ? announcement : null;
}

export function createLocalServerControl(deps: LocalServerDeps): LocalServerControl {
  let child: ServerChild | undefined;
  /** ONE start at a time: a second Start joins the one under way (else two spawns, one orphaned). */
  let inflight: Promise<StartResult> | undefined;
  /** Stop was asked for while a start had not spawned yet. */
  let stopRequested = false;
  /** Children this editor stopped on purpose — their exit is a stop, not a failure. */
  const stoppedByUser = new WeakSet<ServerChild>();
  const ownedChild = (): ServerChild | undefined => (child && !child.exited() ? child : undefined);

  const forget = (spawned: ServerChild): void => {
    if (child === spawned) child = undefined;
  };

  const waitForAnnouncement = async (spawned: ServerChild): Promise<StartResult> => {
    const deadline = deps.now() + (deps.announceTimeoutMs ?? DEFAULT_ANNOUNCE_TIMEOUT_MS);
    for (;;) {
      if (stoppedByUser.has(spawned)) {
        forget(spawned);
        return { kind: "stopped" };
      }
      const announcement = deps.readAnnouncement();
      if (announcement && spawned.pid !== undefined && announcement.pid === spawned.pid) {
        return { kind: "running", port: announcement.port, owned: true, started: true };
      }
      const exit = spawned.exited();
      if (exit) {
        forget(spawned);
        const tail = spawned.stderrTail().trim();
        return { kind: "failed", error: exit.error ?? (tail || `exit code ${String(exit.code)}`) };
      }
      if (deps.now() >= deadline) {
        spawned.kill();
        forget(spawned);
        return { kind: "failed", error: "the server did not announce its port in time" };
      }
      await deps.sleep(POLL_MS);
    }
  };

  const startOnce = async (): Promise<StartResult> => {
    stopRequested = false;
    const running = ownedChild();
    const live = liveAnnouncement(deps);
    if (live) return { kind: "running", port: live.port, owned: Boolean(running && live.pid === running.pid), started: false };
    if (running) return waitForAnnouncement(running);
    const binary = await deps.resolveBinary();
    if (stopRequested) return { kind: "stopped" };
    if (!binary) return { kind: "no-binary" };
    let spawned: ServerChild;
    try {
      spawned = deps.spawn(binary, SERVE_ARGS);
    } catch (error) {
      return { kind: "failed", error: error instanceof Error ? error.message : String(error) };
    }
    child = spawned;
    return waitForAnnouncement(spawned);
  };

  return {
    start() {
      inflight ??= startOnce().finally(() => {
        inflight = undefined;
      });
      return inflight;
    },

    stop() {
      const running = ownedChild();
      if (running) {
        stoppedByUser.add(running);
        running.kill();
        child = undefined;
        return { kind: "stopped" };
      }
      if (inflight) {
        // Still resolving the binary: the start ends without spawning.
        stopRequested = true;
        return { kind: "stopped" };
      }
      const live = liveAnnouncement(deps);
      return live ? { kind: "foreign", ...(live.pid !== undefined ? { pid: live.pid } : {}) } : { kind: "not-running" };
    },

    dispose() {
      const running = ownedChild();
      if (running) {
        stoppedByUser.add(running);
        running.kill();
      }
      child = undefined;
      stopRequested = inflight !== undefined;
    },
  };
}
