/**
 * The `RunTarget` port (PRD 31 §W9 phase 5) — ONE run loop, two places to run it.
 *
 * Both targets read the same `AppBlueprint` and hand the ONE preview surface
 * (`LivePreviewPanel`) and the agent's `runtime.*` tools the same `RunSession`:
 * - `browser`   — the app runs in this tab on our WebContainers runtime (free; D7);
 * - `container` — the app runs in the project's cloud-run container (W1; `livePreview`).
 *
 * The target is chosen from the blueprint (`chooseRunTarget`), never by a user branch,
 * and a target that cannot run the app says why (`RunDecline`) — the panel shows that
 * reason instead of a half-broken preview.
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import type { BrowserWorkforceSession } from '@builderforce/agent-workforce/browser';
import type { WorkforceHostServices, WorkforceRuntime } from '@seanhogg/builderforce-webcontainers/agents';
import type { ManifestListener } from './manifestWatch';
import type { RunProgress } from './runProgress';
import type { ServiceSnapshot } from '@seanhogg/builderforce-webcontainers/app';
import type { EnvironmentView, TopologyLayout } from '@seanhogg/builderforce-webcontainers-core/app/view';

/** The run targets' ids — the ONE list `RunTargetId` and `isRunTargetId` both read. */
export const RUN_TARGET_IDS = ['browser', 'container'] as const;
export type RunTargetId = (typeof RUN_TARGET_IDS)[number];

/**
 * What a `RunSession` says it runs on: a run target's id, or `launcher` — a run the editor's launcher holds (the
 * Environments panel lists it beside the targets' runs; no `RunTarget` produces it). The `host.<id>` words of the
 * `environments` catalog name each.
 */
export type RunSessionTargetId = RunTargetId | 'launcher';

/** Narrow a session's `targetId` to a run target's id — false for a run the editor's launcher holds. */
export function isRunTargetId(id: RunSessionTargetId): id is RunTargetId {
  return (RUN_TARGET_IDS as readonly string[]).includes(id);
}

/** A session a run target produced (`RunTarget.start`, `startRun`): never a `launcher` run, so its `targetId` is a run target's id. */
export type TargetRunSession = RunSession & { readonly targetId: RunTargetId };

/**
 * Why a target declined. `code` is a stable key the UI localizes
 * (`livePreview.reason.<code>`); `detail` is the runtime's own explanation (a
 * service id, the offending command) shown under it as-is.
 */
export interface RunDecline {
  code: RunDeclineCode;
  detail?: string;
}

export type RunDeclineCode =
  /** No blueprint has been detected for the project yet. */
  | 'noBlueprint'
  /** The blueprint could not be read (the request failed) — not the same as "none yet". */
  | 'blueprintUnavailable'
  /** A service's runtime is not one the browser runs (wrangler/Miniflare, Docker, Nuxt, mobile). */
  | 'serviceDeclined'
  /** The database is not Postgres-compatible, or is pinned to another host, so PGlite cannot stand in. */
  | 'databaseDeclined'
  /** The blueprint maps to an application the runtime refuses (duplicate port, cycle…). */
  | 'invalidSpec'
  /** The project has no files to run, or some could not be read. */
  | 'noFiles'
  /** No container is holding a live preview for this project or run. */
  | 'noContainerPreview'
  /** The target failed to start at all (the runtime could not boot, the request failed). */
  | 'runtimeUnavailable'
  /** An agent works in the page's runtime, and starting would end its work. */
  | 'runtimeInUse'
  /** A newer run started before this one finished starting. */
  | 'superseded'
  /** This tab runs an older Builderforce than the one deployed: a chunk it needs is gone (the page reloads to recover). */
  | 'staleClient';

/**
 * Every {@link RunDeclineCode}, as data: the ONE list a surface checks a code against before it words it
 * (`livePreview.reason.<code>`). `satisfies` + the exhaustiveness check below keep it equal to the union.
 */
export const RUN_DECLINE_CODES = [
  'noBlueprint', 'blueprintUnavailable', 'serviceDeclined', 'databaseDeclined', 'invalidSpec', 'noFiles',
  'noContainerPreview', 'runtimeUnavailable', 'runtimeInUse', 'superseded', 'staleClient',
] as const satisfies readonly RunDeclineCode[];
type MissingDeclineCode = Exclude<RunDeclineCode, (typeof RUN_DECLINE_CODES)[number]>;
const everyDeclineCodeListed: [MissingDeclineCode] extends [never] ? true : false = true;
void everyDeclineCodeListed;

/** True when `code` is a run decline the UI words (`livePreview.reason.<code>`). */
export function isRunDeclineCode(code: unknown): code is RunDeclineCode {
  return typeof code === 'string' && (RUN_DECLINE_CODES as readonly string[]).includes(code);
}

export type Acceptance = { ok: true } | ({ ok: false } & RunDecline);

export type RunServiceState = 'starting' | 'live' | 'failed' | 'stopped';

/** The device a service's UI is built for, when that decides how it is previewed. */
export type FormFactor = 'phone';

/** One service of a running app, as the preview surface shows it. */
export interface RunService {
  id: string;
  /** The tab label: the blueprint's service id, or the container's own label. Absent = the app's one service. */
  label?: string;
  state: RunServiceState;
  /** It serves pages a browser can show (a frontend or API), not a database or a one-off step. */
  previewable: boolean;
  /** `phone` opens the preview in a phone frame. Absent = no preference. */
  formFactor?: FormFactor;
  /** The service's role (`frontend`, `backend`, `site`, …), as the runtime reports it: the preview picks the website by it. */
  role?: string;
  /** The manifest's `"preview": true`: the service the preview shows. */
  preview?: boolean;
  /** Where a browser reaches it, once it listens. Absent for databases and one-off tasks. */
  url?: string;
  /** The last failure, until the service is live again. */
  error?: string;
  /**
   * Where that failure happened, as the runtime reports it (`ServiceError.phase`): `dependency` means a service it
   * depends on failed first, so this one is fallout, not the cause. Absent with no failure, or when the runtime gave none.
   */
  failedPhase?: RunServiceFailurePhase;
  /** The service is a one-off package install (`npm install`, `pnpm i`…): its failure is an install failure, not a build. */
  installStep?: true;
}

/** Where a service failed: the runtime's own `ServiceError.phase`, less `stopped` (not a failure) — derived, so it cannot drift. */
export type RunServiceFailurePhase = Exclude<NonNullable<ServiceSnapshot['error']>['phase'], 'stopped'>;

export interface RunLogLine {
  serviceId: string;
  text: string;
  at: number;
  /** `runtime`: a line the runtime wrote ABOUT the service (a restart, an exit). Absent: the service's own output. */
  source?: 'runtime';
}

/** A running app on one target. */
export interface RunDiagnostics {
  activeServices: number;
  runningDatabases: number;
  runningTrainingJobs: number;
  securityEvents: ReadonlyArray<{
    occurredAt: number;
    serviceId: string;
    ruleId: string;
    reasonCode: string;
    action: string;
  }>;
}

/**
 * Whether the run's state outlives the tab (`capabilities.state`, opt-out).
 * `saved`: everything changed so far is stored. `pending`: a save is due or under way.
 * `failed`: the last save failed and is being retried (`detail` says why).
 * `other-tab`: another tab of this project saves its state; this one runs without saving.
 * `unavailable`: this browser keeps nothing (private window, storage blocked) or the saved
 * state could not be read (`detail`); the run goes on without saving.
 * `off`: the environment opted out (`durability: "ephemeral"`).
 */
export interface RunPersistence {
  durability: 'durable' | 'ephemeral';
  status: 'saved' | 'pending' | 'failed' | 'other-tab' | 'unavailable' | 'off';
  /** `persisted`: the browser will not evict it. `best-effort`: it may, under disk pressure. */
  storage: 'persisted' | 'best-effort' | 'unavailable' | 'unknown';
  detail?: string;
}

/** What a run hands the workforce: the runtime's ONE services port (`workforceHostServices`). */
export type { WorkforceHostServices };

/** A run's workforce runtime (`createWorkforceRuntime` over the Builderforce engine, `browserWorkforceEngine`). */
export type RunWorkforceRuntime = WorkforceRuntime<BrowserWorkforceSession>;

/**
 * What "stop" really does to one service of a session. `stop` ends it. `detach` only lets go of it
 * in this view: the thing it runs on (a cloud container) keeps going, so the UI must say Detach /
 * Reattach and never claim it stopped. Absent = `stop`.
 */
export type StopKind = 'stop' | 'detach';

export interface RunSession {
  readonly targetId: RunSessionTargetId;
  /** What `stopService` does (see {@link StopKind}). Data, so no component branches on `targetId` for it. */
  readonly stopKind?: StopKind;
  /** `false` when the session has no output channel to show (a container preview). Absent = it has logs. */
  readonly hasLogs?: boolean;
  /** Every service, in start order. */
  services(): RunService[];
  /** Working directory mounted for this service by the run target. */
  serviceRoot?(serviceId: string): string | undefined;
  diagnostics?(): RunDiagnostics | undefined;
  url(serviceId: string): string | undefined;
  /** Output, history first then live. A target with no log channel yields an empty, closed stream. */
  logs(serviceId?: string): ReadableStream<RunLogLine>;
  /** Restart one service; the others keep running. */
  restart(serviceId: string): Promise<void>;
  /**
   * The environment as ONE projection (`projectEnvironment`): services in start order with state, port, restarts,
   * last error and what each waits on. Absent on a target that does not run an application runtime (a container
   * preview); `undefined` once the session was stopped.
   */
  environment?(): EnvironmentView | undefined;
  /** The services as start layers and `dependsOn` edges (`topologyLayout` over the run's spec). Absent where `environment` is. Never throws: an invalid graph has no layout (`undefined`), recorded once by the session. */
  topology?(): TopologyLayout | undefined;
  /** Stop one service and every service that depends on it. A no-op once the session was stopped. */
  stopService?(serviceId: string): Promise<void>;
  /** Start one service after the services it depends on. Rejects with `ApplicationStartError` when it failed or was stopped. */
  startService?(serviceId: string): Promise<void>;
  /** Acknowledge pending resource checkpoints before suspending a recoverable session. */
  checkpoint?(): Promise<void>;
  /** Whether and how the run's state is being kept. Changes are announced through `onState`. */
  persistence?(): RunPersistence | undefined;
  /**
   * The ports a workforce of the app's own agents runs on (`lib/workforce`): present when the run's manifest
   * declares agents and the target can host them in this tab; absent otherwise.
   */
  workforceHost?(): Promise<WorkforceHostServices>;
  /**
   * Hear the run's manifest change while it runs (the environment's resolved manifest, re-read from the run's filesystem);
   * present with `workforceHost`. Returns the unsubscribe.
   */
  watchManifest?(listener: ManifestListener, onError: (error: unknown) => void): () => void;
  /**
   * The run's workforce runtime (launch, stop, the `runtime.workforce_*` tools, scheduled agent fires), over
   * `workforceHost`: set by a target that hosts the agents; absent, `lib/workforce` builds one from `workforceHost`.
   */
  workforce?: RunWorkforceRuntime;
  /** Stop every service and release the session. */
  stop(): Promise<void>;
  /** Whether the session was stopped or revoked: what tells a stopped run with no services from a running one. */
  stopped?(): boolean;
  /** Called whenever any service's state or URL changes. Returns the unsubscribe. */
  onState(listener: () => void): () => void;
}

/** What a target needs to start an app, beyond the blueprint. */
export interface RunContext {
  projectId: string;
  /**
   * The PLATFORM (server) project this run belongs to; absent for a local workspace, whose `projectId` is a local id the
   * platform does not know. It qualifies the workforce's platform memory: absent, the agents' memory stays on this device.
   */
  platformProjectId?: string;
  /** The run whose container holds the preview (container target), when known. */
  executionId?: number | null;
  /** The project's files, path → content (browser target). */
  loadFiles: () => Promise<RunFiles>;
  loadManifestFiles?: () => Promise<RunFiles>;
  /** Where the start reports its stages and its processes' output as they happen (`runProgress.ts`). Absent: nobody listens. */
  progress?: RunProgress;
}

/** The files to mount, and any the store listed but could not read. */
export interface RunFiles {
  files: Record<string, string>;
  unreadable: string[];
}

export type RunStart = { ok: true; session: TargetRunSession } | ({ ok: false } & RunDecline);

export interface RunTarget {
  readonly id: RunTargetId;
  /**
   * `attach` — the app is already running elsewhere (a container run); opening the
   * preview just connects to it. `request` — starting it costs the user (their tab's
   * CPU and memory), so it starts only on an explicit Run.
   */
  readonly startsOn: 'attach' | 'request';
  /** Whether this target can run the app — synchronous and side-effect free. */
  accepts(blueprint: AppBlueprint | null): Acceptance;
  acceptsWorkspace?(blueprint: AppBlueprint | null, context: RunContext): Promise<Acceptance>;
  /**
   * Start the app. Resolves `ok: false` when the target turns out unable to run it
   * after all (no container is live). A rejection is a decline too (`runtimeUnavailable`),
   * except a plan-limit 402, which the surface renders as an upgrade gate.
   */
  start(blueprint: AppBlueprint | null, context: RunContext): Promise<RunStart>;
}

/** An empty, already-closed log stream — for a target without a log channel. */
export function closedLogStream(): ReadableStream<RunLogLine> {
  return new ReadableStream<RunLogLine>({ start: (controller) => controller.close() });
}
