/**
 * The manifest's workforce as ONE host assembly, shared by every browser-page host (the web Studio's browser run and the
 * VS Code launcher's `agents` plugin; Agent World convergence D5): the runtime's workforce (`createWorkforceRuntime`) over
 * the Builderforce engine, the budget follower that applies a manifest edit once the workforce is up, and the binding of the
 * scheduler's agent fires to the runtime. A host supplies only its services port (page, model relay, storage) and what it
 * adds to it; the lifecycle (launch, kickoff after the grants, stop, the `runtime.workforce_*` tools) is the runtime's.
 */
import { createWorkforceRuntime, type WorkforceEngine, type WorkforceHostServices, type WorkforceRuntime } from "@seanhogg/builderforce-webcontainers/agents";
import { browserWorkforceEngine, type BrowserWorkforceServices, type BrowserWorkforceSession } from "./browser.js";
import { createManifestFollower, type ManifestFollower } from "./manifestFollower.js";

/** A workforce runtime over the Builderforce engine: what a run (a tab's browser run, a launcher page) holds. */
export type BrowserWorkforceRuntime = WorkforceRuntime<BrowserWorkforceSession>;

export interface ManifestWorkforceOptions {
  /** The host's services port (`workforceHostServices`), read at launch. */
  services(): WorkforceHostServices | Promise<WorkforceHostServices>;
  /**
   * What THIS host adds to the port (the web tab's open canvas, a live-source fetch of its own), given the runtime it is
   * for. Merged over the port the host built.
   */
  extend?(port: WorkforceHostServices, runtime: BrowserWorkforceRuntime): Partial<BrowserWorkforceServices>;
}

/**
 * The Builderforce engine as the runtime's `WorkforceEngine`. The runtime's port types the engine-owned members (`canvas`, `memory`,
 * `fetchSource`) as `unknown` — it does not know their shapes — while the engine reads `canvas` as a {@link BrowserWorkforceServices}
 * `WorkforceCanvasPort`: the host that supplies it (`extend`) is the one that built it to that shape, so the port is handed over as is.
 */
const builderforceEngine: WorkforceEngine<BrowserWorkforceSession> = (services) => browserWorkforceEngine(services as BrowserWorkforceServices);

/** The ONE way a host builds its manifest workforce runtime: the Builderforce engine over the host's services. */
export function createManifestWorkforceRuntime(options: ManifestWorkforceOptions): BrowserWorkforceRuntime {
  const runtime: BrowserWorkforceRuntime = createWorkforceRuntime({
    engine: builderforceEngine,
    services: async () => {
      const port = await options.services();
      if (!options.extend) return port;
      return { ...port, ...options.extend(port, runtime) } as WorkforceHostServices;
    },
  });
  return runtime;
}

/**
 * A manifest follower bound to `runtime`: it is subscribed to the manifest BEFORE the workforce exists (an edit that
 * arrives while it starts, or waits on its grants, is kept), and attaches itself to each workforce the runtime starts, so
 * the kept edit is applied right after it is up. The ONE place a host wires a follower to a workforce.
 */
export function bindManifestFollower(runtime: BrowserWorkforceRuntime, onError: (error: unknown) => void): ManifestFollower & { dispose(): void } {
  const follower = createManifestFollower(onError);
  let attached: BrowserWorkforceSession | undefined;
  const attach = () => {
    const held = runtime.current();
    if (!held || held === attached) return;
    attached = held;
    follower.attach(held.workforce, held.org.budget);
  };
  const unsubscribe = runtime.subscribe(attach);
  attach();
  return { ...follower, dispose: unsubscribe };
}

/** What a scheduler offers a runtime: bind the targets its fires go to; returns the unbind. */
export interface AgentScheduleBinder {
  bind(targets: { agent: BrowserWorkforceRuntime["fireAgentTrigger"] }): () => void;
}

/**
 * The manifest's agent cron triggers assign their agent work while its workforce runs: bound when a workforce is
 * launched, unbound when it stops (with none launched a fire is skipped). Returns the stop.
 */
export function bindWorkforceSchedule(runtime: BrowserWorkforceRuntime, schedule: AgentScheduleBinder): () => void {
  let unbind: (() => void) | undefined;
  const sync = () => {
    if (runtime.current()) unbind ??= schedule.bind({ agent: runtime.fireAgentTrigger });
    else {
      unbind?.();
      unbind = undefined;
    }
  };
  const unsubscribe = runtime.subscribe(sync);
  sync();
  return () => {
    unsubscribe();
    unbind?.();
    unbind = undefined;
  };
}
