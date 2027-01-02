/**
 * The EnvironmentRegistry port — every live environment of the signed-in user in this workspace.
 *
 * The registry is a union of environment SOURCES (`registerEnvironmentSource`), each a read over runs one place
 * holds, with no server table and nothing persisted:
 *  - the browser source (always present): the runs this tab holds (`activeRun`). A browser run lives only in the tab
 *    that started it; the preview surface publishes a run when it starts one and withdraws it when it lets go.
 *  - any other source a host registers at startup — the VS Code webview registers the editor's launcher runs
 *    (`clients/vscode/webview/src/environments/bridgeLauncherSource.ts`), so the same panel lists both.
 * `list` concatenates the sources; `subscribe` tells a listener about a run that appeared or went, about any service
 * state change inside one, AND about a source being added or removed, so a panel redraws without a reload.
 */
import { activeRuns, subscribeActiveRuns, type ActiveRun } from './activeRun';
import { cardKey } from './runOfCard';
import type { RunSession } from './runTarget';

export interface LiveEnvironment {
  /** Stable per environment, unique across sources (the browser source uses the project id, and the card's when one runs it). */
  key: string;
  projectId: string;
  session: RunSession;
}

/** One place that holds live environments. A session it lists exposes the surface the panel consumes (`environment`, `stopService`, `startService`, `restart`, `onState`). */
export interface EnvironmentSource {
  /** Every environment this source holds that has not stopped. */
  list(): LiveEnvironment[];
  /** Hear an environment appearing or leaving, and any state change inside a listed one. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

export interface EnvironmentRegistry {
  /** Every run that was published and has not stopped, across every source. */
  list(): LiveEnvironment[];
  /** Hear a run appearing or leaving, and any state change inside a listed run. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

function toLive(run: ActiveRun): LiveEnvironment {
  return { key: cardKey(run), projectId: run.projectId, session: run.session };
}

/** The browser source: the runs this tab holds. */
export const browserRunSource: EnvironmentSource = {
  list: () => activeRuns().filter((run) => !run.session.stopped?.()).map(toLive),
  subscribe(listener) {
    let offSessions: Array<() => void> = [];
    const wire = () => {
      offSessions.forEach((off) => off());
      offSessions = browserRunSource.list().map((env) => env.session.onState(listener));
    };
    wire();
    const offRuns = subscribeActiveRuns(() => { wire(); listener(); });
    return () => {
      offRuns();
      offSessions.forEach((off) => off());
      offSessions = [];
    };
  },
};

const sources: EnvironmentSource[] = [browserRunSource];
const sourceSetListeners = new Set<() => void>();

/** Add a source to the registry (a host's own runs). Returns the removal; a source registered twice is listed once. */
export function registerEnvironmentSource(source: EnvironmentSource): () => void {
  // The same source object registers once: a repeat is not a registration, so its remover removes nothing.
  if (sources.includes(source)) return () => {};
  sources.push(source);
  sourceSetListeners.forEach((listener) => listener());
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const at = sources.indexOf(source);
    if (at < 0 || source === browserRunSource) return;
    sources.splice(at, 1);
    sourceSetListeners.forEach((listener) => listener());
  };
}

export const environmentRegistry: EnvironmentRegistry = {
  list: () => sources.flatMap((source) => source.list()),
  subscribe(listener) {
    let offSources: Array<() => void> = [];
    const wire = () => {
      offSources.forEach((off) => off());
      offSources = sources.map((source) => source.subscribe(listener));
    };
    wire();
    const onSourceSet = () => { wire(); listener(); };
    sourceSetListeners.add(onSourceSet);
    return () => {
      sourceSetListeners.delete(onSourceSet);
      offSources.forEach((off) => off());
      offSources = [];
    };
  },
};
