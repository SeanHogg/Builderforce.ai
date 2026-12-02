/**
 * The run sandbox's egress-policy LIFECYCLE, extracted from `AgentContainerDO` so the DO keeps
 * thin hooks only. The global switch or an operator-selected execution enables enforcement.
 * Inactive instances retain their existing behavior apart from {@link dropStaleEgressConfig} and the
 * marker clears in {@link SandboxEgressLifecycle.onStart} and {@link SandboxEgressLifecycle.onStop}
 * (both run regardless of the flag), which exist to undo our own state.
 *
 * Vocabulary:
 *  - RESTRICTED instance: an `exec:*` DO, or any DO whose persisted state says WE restricted it
 *    ({@link hasPersistedEgress}). A web scan or managed host is never restricted, named or not.
 *  - STARTED-RESTRICTED marker: "the CURRENT container started with `enableInternet = false`",
 *    written by `onStart`, cleared by every open start, by `onStop`, and by the gate.
 */
import { egressEnforced, execIdFromName, internalApiHost, isRunSandboxName } from '../../application/runtime/sandbox/egressAllowlist';
import { executionRolloutIds } from '../../application/runtime/sandbox/executionRollout';
import type { Env } from '../../env';

export const EXEC_KEY = 'executionId';
/** Persisted marker that this instance is a run sandbox under the egress allowlist. */
export const EGRESS_KEY = 'egressPolicy';
/** Written only when the container ACTUALLY started with `enableInternet = false`; a running
 *  container without it started open and must be destroyed. */
export const STARTED_RESTRICTED_KEY = 'egressStartedRestricted';
/** The library's own persisted interception config (`container.js` OUTBOUND_CONFIGURATION_KEY). */
export const LIBRARY_OUTBOUND_KEY = 'OUTBOUND_CONFIGURATION';
/** Name of our handler in the library's `outboundHandlers` registry. */
export const EGRESS_HANDLER_NAME = 'egressAllowlist';
/** A destroy that has not returned by now is treated as failed (the gate answers 503 and retries). */
export const DESTROY_TIMEOUT_MS = 10_000;

/** The slice of the `/sandbox/open` spec the DO reads. */
export interface OpenBody { executionId?: number; preview?: { port?: number } }

/** Reports a swallowed error (the DO's durable error reporter); optional so the free functions stay callable bare. */
export type ReportFn = (error: unknown, where: string) => void;

type Kv = { get(key: string): unknown; put?(key: string, value: unknown): void; delete?(key: string): unknown };
type PersistedConfig = { outboundHandlerOverride?: { method?: string; params?: unknown } };

export const nameOf = (ctx: unknown): string | undefined => (ctx as { id?: { name?: string } }).id?.name;
const kvOf = (ctx: unknown): Kv | undefined => (ctx as { storage?: { kv?: Kv } }).storage?.kv;

type RolloutEnv = Pick<Env, 'SANDBOX_EGRESS_ENFORCE' | 'SANDBOX_EGRESS_EXECUTIONS' | 'SANDBOX_EGRESS_TASKS' | 'AGENT_CONTAINER'>;
type EgressRollout = 'global' | 'off' | 'unknown' | 'awaitingIdentity' | number;
// This key is written only after matching the DO's name or its namespace-derived identity.
// Older executionId and egressPolicy entries could have originated in the open request.
const VERIFIED_EXECUTION = 'egressVerifiedExecution';

const VERIFIED_CONTAINER_NAME = 'egressVerifiedContainerName';
export const EXECUTION_HINT = 'x-bf-internal-execution-id';
export const CONTAINER_HINT = 'x-bf-internal-container-name';

function executionNumber(text: string | null): number | undefined {
  if (!text || !/^[1-9]\d*$/.test(text)) return undefined;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : undefined;
}

export function egressRollout(ctx: unknown, env: RolloutEnv, report?: ReportFn, hints?: Headers): EgressRollout {
  const global = egressEnforced(env);
  const tasks = executionRolloutIds(env.SANDBOX_EGRESS_TASKS);
  const ids = executionRolloutIds(env.SANDBOX_EGRESS_EXECUTIONS);
  if (!global && !ids.length && !tasks.length) return 'off';

  try {
    const kv = kvOf(ctx);
    let name = nameOf(ctx);
    // Recover a tagged name only from our own verified name marker. The old
    // executionId key is request attribution and cannot establish task identity.
    if (name === undefined) {
      const saved = kv?.get(VERIFIED_CONTAINER_NAME);
      if (typeof saved === 'string') name = saved;
    }
    const actual = (ctx as { id?: DurableObjectId }).id;
    const namespace = env.AGENT_CONTAINER;
    if (name === undefined && typeof actual?.equals === 'function' && namespace) {
      const matches = (candidate: string) => actual.equals(namespace.idFromName(candidate));
      const selected = ids.find(id => matches(`exec:${id}`));
      if (selected !== undefined) return selected;
      if (!tasks.length) return global ? 'global' : 'off';
      const id = executionNumber(hints?.get(EXECUTION_HINT) ?? null);
      if (id !== undefined) {
        const tagged = tasks.map(task => `wc-task:${task}:exec:${id}`).find(matches);
        name = tagged ?? (matches(`exec:${id}`) ? `exec:${id}` : undefined);
      }
      const host = hints?.get(CONTAINER_HINT);
      if (name === undefined && host && /^(?:managed-host|web-scan):/.test(host) && matches(host)) name = host;
    }
    if (name !== undefined) {
      const tagged = /^wc-task:([1-9]\d*):exec:([1-9]\d*)$/.exec(name);
      if (tagged) {
        const execution = executionNumber(tagged[2]!);
        if (!execution) return 'unknown';
        // The tag is part of the actual DO identity. Persist before any start so
        // a rebuild around a running container can install its policy synchronously.
        if (kv?.get(VERIFIED_CONTAINER_NAME) !== name) {
          if (!kv?.put) return 'unknown';
          kv.put(VERIFIED_CONTAINER_NAME, name);
        }
        return global || tasks.includes(Number(tagged[1])) || ids.includes(execution) ? execution : 'off';
      }
      return global ? 'global' : ids.find(id => name === `exec:${id}`) ?? 'off';
    }
    if (tasks.length) return 'awaitingIdentity';
    if (global) return 'global';
    const saved = kv?.get(VERIFIED_EXECUTION);
    if (typeof saved === 'number' && Number.isSafeInteger(saved) && saved > 0) return ids.includes(saved) ? saved : 'off';
  } catch (error) {
    report?.(error, 'egressRollout');
  }
  return 'unknown';
}

/**
 * Synchronous (it runs before `super()`): does persisted state say WE restricted this instance?
 * Either our own {@link EGRESS_KEY}, or a library config whose handler override is ours. A bare
 * library config does NOT count: once any exec instance registers in an isolate, the library
 * writes a (per-host, zero-host) config for every later instance, scans and managed hosts included.
 */
export function hasPersistedEgress(ctx: unknown): boolean {
  try {
    const kv = kvOf(ctx);
    if (!kv) return false;
    if (kv.get(EGRESS_KEY) !== undefined) return true;
    return (kv.get(LIBRARY_OUTBOUND_KEY) as PersistedConfig | undefined)?.outboundHandlerOverride?.method === EGRESS_HANDLER_NAME;
  } catch { return false; }
}

/** Should the allowlist handler be registered before `super()`? (Enforcement on, and this is — or
 *  might be, when nameless — a run sandbox.) A nameless rebuild MUST register, or the library drops
 *  the persisted override while keeping intercept-all. */
export function shouldRegisterEgressHandler(ctx: unknown, rollout: EgressRollout): boolean {
  if (rollout !== 'global') return rollout !== 'off' && rollout !== 'awaitingIdentity';
  const name = nameOf(ctx);
  return isRunSandboxName(name) || name === undefined || hasPersistedEgress(ctx);
}

/** Remove a stopped instance's stale interception config. For a still-running instance
 * preserve the live interceptors but release our handler override: another cohort member
 * may have registered that handler in the same isolate. The library removes the remaining
 * live interceptors following shutdown. */
export function dropStaleEgressConfig(ctx: unknown, rollout: EgressRollout, report?: ReportFn): void {
  if (rollout !== 'off') return;
  try {
    const kv = kvOf(ctx);
    const saved = kv?.get(LIBRARY_OUTBOUND_KEY) as PersistedConfig | undefined;
    if (saved === undefined) return;
    if (!(ctx as { container?: { running?: boolean } }).container?.running) {
      kv?.delete?.(LIBRARY_OUTBOUND_KEY);
    } else if (saved?.outboundHandlerOverride?.method === EGRESS_HANDLER_NAME) {
      const retained = { ...saved };
      delete retained.outboundHandlerOverride;
      kv?.put?.(LIBRARY_OUTBOUND_KEY, retained);
    }
  } catch (error) {
    report?.(error, 'dropStaleEgressConfig'); // best effort: a failed cleanup must never block construction
  }
}

/** The library fields the rehydrate step sets (`outboundHandlerOverride` is not in its .d.ts). */
export interface RestrictionTarget { enableInternet: boolean; outboundHandlerOverride?: { method: string; params?: unknown } }

/**
 * Synchronously after `super()`: a rebuilt restricted instance starts with `enableInternet = true`
 * (a field default) and — after an ON, OFF, ON toggle — with intercept-all and NO handler override,
 * so the library's open fetch fallback would run. Put both back. This lands in time: the library's
 * constructor callback reads `enableInternet` and the override only after its first `await`
 * (`container.js`: `await this.scheduleNextAlarm()` precedes `applyOutboundInterception`).
 */
export function rehydrateRestriction(target: RestrictionTarget, ctx: unknown, env: Pick<Env, 'INTERNAL_API_BASE_URL'>, rollout: EgressRollout, report?: ReportFn): void {
  if (rollout === 'off' || rollout === 'awaitingIdentity') return;
  const name = nameOf(ctx);
  if (rollout === 'global' && !isRunSandboxName(name) && !hasPersistedEgress(ctx)) return;
  target.enableInternet = false;
  if (rollout === 'global' && target.outboundHandlerOverride?.method === EGRESS_HANDLER_NAME) return; // the library restored ours
  let saved: { executionId?: number | null; internalHost?: string | null } | undefined;
  try {
    saved = kvOf(ctx)?.get(EGRESS_KEY) as typeof saved;
  } catch (error) {
    report?.(error, 'rehydrateRestriction'); // unreadable ⇒ defaults (id from the name, host from the env)
  }
  target.outboundHandlerOverride = {
    method: EGRESS_HANDLER_NAME,
    params: rollout === 'global'
      ? { executionId: execIdFromName(name) ?? saved?.executionId ?? null, internalHost: saved?.internalHost ?? internalApiHost(env) }
      : { executionId: typeof rollout === 'number' ? rollout : null, internalHost: internalApiHost(env) },
  };
}

interface EgressStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<unknown>;
}

/** What the lifecycle needs from its DO. */
export interface EgressHost {
  ctx: { id?: { name?: string }; storage: EgressStorage; container?: { running: boolean } };
  env: RolloutEnv & Pick<Env, 'INTERNAL_API_BASE_URL'>;
  destroy(): Promise<void>;
  /** Drop internet, register the handler, turn interception on, install the override. */
  restrict(executionId: number | null, internalHost: string | null): Promise<void>;
  report(error: unknown, operation: string, level?: 'warning'): void;
}

export class SandboxEgressLifecycle {
  /** unknown (not decided), open (not a run sandbox — cached so scans pay no storage read), applied. */
  private state: 'unknown' | 'open' | 'applied' = 'unknown';
  private disabledLogged = false;
  /** Tail of the serialized gate chain: concurrent requests queue behind ONE in-flight gate. */
  private gateTail: Promise<unknown> = Promise.resolve();

  constructor(private readonly host: EgressHost, public rollout: EgressRollout) {}

  identify(hints: Headers): void {
    if (this.rollout === 'awaitingIdentity') {
      this.rollout = egressRollout(this.host.ctx, this.host.env,
        (error, where) => this.host.report(error, where, 'warning'), hints);
    }
  }

  private get storage(): EgressStorage { return this.host.ctx.storage; }
  private get running(): boolean { return !!this.host.ctx.container?.running; }

  /**
   * Keep the marker equal to "the CURRENT container started without internet". Written only when
   * enforcement is on and internet really is off; cleared on ANY start with internet (e.g.
   * enforcement toggled off, then on, mid-run). Off, the cost is one read and no write unless a
   * marker exists.
   */
  async onStart(enableInternet: boolean): Promise<void> {
    if (enableInternet === false) {
      if (this.rollout !== 'off') await this.storage.put(STARTED_RESTRICTED_KEY, true);
    } else if ((await this.storage.get(STARTED_RESTRICTED_KEY)) !== undefined) {
      await this.storage.delete(STARTED_RESTRICTED_KEY);
    }
  }

  /** The container stopped: whatever started it is gone, so is the claim. `onStart` never runs when
   *  the port wait throws, so without this a stale `true` could outlive its container. */
  async onStop(): Promise<void> {
    // Regardless of the flag: a restricted container that stops AFTER the flag was turned OFF, followed
    // by an open start under flag OFF whose port wait throws (so `onStart` never clears it), would
    // otherwise leave a stale `true` that vouches for the open container once the flag is back ON.
    if ((await this.storage.get(STARTED_RESTRICTED_KEY)) !== undefined) await this.storage.delete(STARTED_RESTRICTED_KEY);
  }

  /** SIGKILL and confirm gone; a hung destroy is abandoned after {@link DESTROY_TIMEOUT_MS} (throws). */
  async destroyAndConfirm(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const destroyed = this.host.destroy();
    // A rejection after the race has settled has no awaiter: record it so it is never unhandled.
    destroyed.catch((error: unknown) => this.host.report(error, 'destroyAndConfirm.late', 'warning'));
    await Promise.race([
      destroyed,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('container destroy timed out')), DESTROY_TIMEOUT_MS); }),
    ]).finally(() => clearTimeout(timer));
    await this.waitUntilStopped();
    await this.storage.delete(STARTED_RESTRICTED_KEY);
  }

  private async waitUntilStopped(): Promise<void> {
    for (let i = 0; i < 100 && this.running; i++) await new Promise((r) => setTimeout(r, 100));
    if (this.running) throw new Error('container did not stop before the egress policy');
  }

  private async isRestricted(): Promise<boolean> {
    if (this.rollout !== 'global') return this.rollout !== 'off' && this.rollout !== 'awaitingIdentity';
    const name = nameOf(this.host.ctx);
    if (name !== undefined && !isRunSandboxName(name)) return false; // a scan / managed host is never ours
    return isRunSandboxName(name) || hasPersistedEgress(this.host.ctx) || (await this.storage.get(EXEC_KEY)) !== undefined;
  }

  /**
   * A restricted instance whose container is running but never recorded a restricted start started
   * OPEN (before enforcement, or a destroy that timed out) and is destroyed. Returns true only when a
   * destroy was actually ATTEMPTED (succeeded or not): a caller deciding whether to keep the
   * container alive must not then. A failed identity/marker READ returns false — nothing was
   * attempted, and the caller falls through to the normal idle decision (stop unless a job is running).
   * Never throws (it may run inside `blockConcurrencyWhile`, where a throw resets the DO).
   */
  async destroyIfStartedOpen(): Promise<boolean> {
    try {
      if (!this.running || !(await this.isRestricted())) return false;
      if ((await this.storage.get(STARTED_RESTRICTED_KEY)) === true) return false;
    } catch (error) {
      this.host.report(error, 'destroyIfStartedOpen', 'warning');
      return false;
    }
    try {
      await this.destroyAndConfirm();
    } catch (error) {
      this.host.report(error, 'destroyIfStartedOpen', 'warning');
    }
    return true;
  }

  /**
   * Gate every proxied request on the egress policy. A Response means "answer with this" (fail
   * closed: a run sandbox whose policy cannot be applied is never proxied); null means proceed.
   * Concurrent calls are serialized so a request arriving mid-destroy waits for it.
   */
  gate(openBody: OpenBody | null): Promise<Response | null> {
    if (this.rollout === 'unknown' || this.rollout === 'awaitingIdentity') return Promise.resolve(Response.json({ ok: false, error: 'sandbox execution identity unavailable' }, { status: 503 }));
    if (this.rollout === 'off') {
      if (!this.disabledLogged) {
        this.disabledLogged = true;
        console.info(JSON.stringify({ event: 'sandbox.egress.enforcement_disabled', note: 'execution is outside the enforced rollout' }));
      }
      return Promise.resolve(null);
    }
    if (this.state === 'open') return Promise.resolve(null);
    if (this.state === 'applied' && !openBody) return Promise.resolve(null);
    const run = this.gateTail.then(() => this.decide(openBody));
    // decide() reports and answers 503 itself; the tail only keeps the chain alive, and anything
    // that still escapes it is reported here rather than dropped.
    this.gateTail = run.catch((error: unknown) => this.host.report(error, 'gateEgress.tail'));
    return run;
  }

  /**
   * Identity, not request order, decides. The flag is persisted BEFORE anything is applied, so a
   * restart restricts the instance even when applying fails; the executionId of an `exec:N`
   * instance comes from its NAME first. A running container without the marker started open and is
   * destroyed and confirmed gone before the policy is applied.
   *
   * (Not done: writing the marker before a start the gate is about to cause. If `onStart` then never
   * ran and enforcement was later toggled off, that marker would vouch for an open-started container.)
   */
  private async decide(openBody: OpenBody | null): Promise<Response | null> {
    if (this.state === 'open') return null;
    if (this.state === 'applied' && !openBody) return null;
    try {
      const name = nameOf(this.host.ctx);
      if (this.rollout === 'global' && name !== undefined && !isRunSandboxName(name)) { this.state = 'open'; return null; }
      const saved = await this.storage.get<{ executionId: number | null; internalHost: string | null }>(EGRESS_KEY);
      const execKey = await this.storage.get<number>(EXEC_KEY);
      if (this.rollout === 'global' && !isRunSandboxName(name) && !saved && execKey === undefined && !openBody && !hasPersistedEgress(this.host.ctx)) {
        // Nameless and nothing persisted says it is a run sandbox: let it through (a scan or managed
        // host must not get a permanent 503). NOT cached — an exec sandbox's `/sandbox/open` arrives
        // later and is gated normally.
        return null;
      }
      const executionId = typeof this.rollout === 'number' ? this.rollout : execIdFromName(name) ?? (typeof openBody?.executionId === 'number' ? openBody.executionId : undefined) ?? saved?.executionId ?? execKey ?? null;
      const internalHost = internalApiHost(this.host.env);
      if (this.state === 'applied' && saved?.executionId === executionId) return null;
      if (typeof this.rollout === 'number') await this.storage.put(VERIFIED_EXECUTION, this.rollout);
      await this.storage.put(EGRESS_KEY, { executionId, internalHost });
      const marker = await this.storage.get(STARTED_RESTRICTED_KEY);
      if (this.running) {
        if (marker !== true) await this.destroyAndConfirm();
      } else if (marker !== undefined) {
        await this.storage.delete(STARTED_RESTRICTED_KEY); // not running ⇒ any marker is stale
      }
      await this.host.restrict(executionId, internalHost);
      this.state = 'applied';
      return null;
    } catch (error) {
      this.host.report(error, 'gateEgress');
      return Response.json({ ok: false, error: 'sandbox egress policy could not be applied' }, { status: 503 });
    }
  }
}
