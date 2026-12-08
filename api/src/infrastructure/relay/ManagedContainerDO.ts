/**
 * ManagedContainerDO — the one base of every Cloudflare Container this API runs
 * (`AgentContainerDO`, `QaRunnerContainerDO`, `StageSandboxContainerDO`,
 * `MediaRenderContainerDO`).
 *
 * Eight copies of `defaultPort = 8080` / `enableInternet = true` and four identical
 * `onError` overrides lived in the four classes; the shared configuration is now stated
 * once here, and a class states only what is its own (`sleepAfter`, and — for the run
 * sandbox — the egress policy).
 *
 * It also owns the one thing every container needs for the plan's container-minute
 * allowance: a start/stop time recorder. `onStart` and `onStop` are the two moments a
 * container's running time is knowable, so the base records them
 * ({@link createContainerTimeRecorder}) and hands a subclass its own work through
 * {@link afterStart} / {@link afterStop}.
 */
import { Container } from '@cloudflare/containers';
import { createDurableErrorReporter } from '../../application/observability/durableErrorReporter';
import type { Env } from '../../env';
import { createContainerTimeRecorder, type ContainerTimeRecorder } from './containerTimeRecorder';
import { nameOf } from './sandboxEgressLifecycle';

/** The port every container image's HTTP server listens on. */
export const CONTAINER_PORT = 8080;

export abstract class ManagedContainerDO extends Container<Env> {
  /** The container's HTTP server listens here (each image's `server.mjs`). */
  defaultPort = CONTAINER_PORT;

  /** Outbound internet from the container. A class that restricts it (the run sandbox) turns it off. */
  enableInternet = true;

  /** This container class's label on a recorded time span (`agent`, `qa-runner`, …). */
  protected abstract readonly containerKind: string;

  /** The recorder for THIS instance's running time (the sink writes the `container_minutes` ledger). */
  private timeRecorder(): ContainerTimeRecorder {
    return createContainerTimeRecorder({
      storage: this.ctx.storage,
      // The ledger and database client load on the first span, not at Worker startup: every container class is
      // exported from the entry, and their static graph is the whole schema (Cloudflare's 10021 startup CPU limit).
      sink: { record: (span) => Promise.all([import('../database/connection'), import('../../application/runtime/containerMinutes')])
        .then(([db, minutes]) => minutes.recordContainerMinutes(db.buildDatabase(this.env), this.env, span)) },
      kind: this.containerKind,
      instance: () => nameOf(this.ctx) ?? null,
      reportError: createDurableErrorReporter('infrastructure/relay/ManagedContainerDO.ts', this.env, this.ctx),
    });
  }

  override async onStart(): Promise<void> {
    await this.timeRecorder().started();
    await this.afterStart();
  }

  override async onStop(): Promise<void> {
    await this.timeRecorder().stopped();
    await this.afterStop();
  }

  /** A subclass's own start work (the run sandbox records its egress marker here). */
  protected afterStart(): Promise<void> | void {}

  /** A subclass's own stop work. */
  protected afterStop(): Promise<void> | void {}

  override async onError(error: unknown): Promise<unknown> {
    console.error(`[${this.containerKind} container] error`, error);
    return error;
  }
}
