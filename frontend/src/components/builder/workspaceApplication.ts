import { MANIFEST_PATH, MANIFEST_READ_PATHS } from '@builderforce/app-detect/manifest';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { RunProgress } from '@/lib/runTarget/runProgress';
import { staleClientDecline } from '@/lib/runTarget/staleClient';
import { applicationPreviewOf } from '@/lib/runTarget/previewService';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { registerRunRestart } from '@/lib/runTarget/runRestarts';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { notifyWorkspaceFilesChanged } from '@/lib/workspaceFileEvents';
import { isGeneratedPath } from '@/lib/workspace/generatedPaths';
import { readStoreFiles } from '@/lib/workspace/readStoreFiles';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

type RunTargetModules = [typeof import('@/lib/runTarget/runTargetRegistry'), typeof import('@/lib/runTarget/runtimeTools/runtimeToolRouter')];
type ManifestModule = typeof import('@seanhogg/builderforce-webcontainers-core/manifest');

/** Where the application loads the code it runs with — lazily, so the editor's bundle pays nothing until Run. */
export interface WorkspaceApplicationModules {
  runTargets(): Promise<RunTargetModules>;
  manifest(): Promise<ManifestModule>;
}

const LAZY_MODULES: WorkspaceApplicationModules = {
  runTargets: () => Promise.all([import('@/lib/runTarget/runTargetRegistry'), import('@/lib/runTarget/runtimeTools/runtimeToolRouter')]),
  manifest: () => import('@seanhogg/builderforce-webcontainers-core/manifest'),
};

interface WorkspaceApplicationOptions {
  /** Opens a run's progress reporter, once per launch (`RunProgressFanout.begin`): a superseded run's reporter goes quiet. */
  openProgress?: () => RunProgress;
  /** The lazy loaders (a test injects failing ones). */
  modules?: WorkspaceApplicationModules;
  /** The board's card this application is, published with its run. */
  siteId?: string;
}

/**
 * The ONE owner of a Studio / Canvas App run's lifetime: while it holds a run, that run is published to this tab's
 * agent tools (`activeRun`), served to other tabs' agents (`serveRuntimeToolsFromThisTab`, counted, so a preview
 * serving too is not served twice) and offered for restart (`runRestarts`); a release withdraws all three.
 */
export function createWorkspaceApplication(
  store: WorkspaceFileStore,
  changed: (session: RunSession | undefined) => void,
  { openProgress, modules: load = LAZY_MODULES, siteId }: WorkspaceApplicationOptions = {},
) {
  const projectId = String(store.id);
  let session: RunSession | undefined;
  let unsubscribe: (() => void) | undefined;
  let tail: Promise<unknown> = Promise.resolve();
  let generation = 0;
  /** Withdraws what the held run offers beyond this surface (tool serving, restart). */
  let hosting: (() => void) | undefined;

  function status() {
    return { ok: true as const, running: Boolean(session), services: session?.services() ?? [], diagnostics: session?.diagnostics?.(), persistence: session?.persistence?.() };
  }

  function serialize<T>(work: () => Promise<T>): Promise<T> {
    // Each caller receives its own outcome. Both settlements release the next command.
    const result = tail.then(work, work);
    tail = result;
    return result;
  }

  async function release(notify: boolean) {
    const releasing = generation;
    const held = session;
    if (held) await held.stop();
    if (session !== held) return;
    unsubscribe?.();
    unsubscribe = undefined;
    session = undefined;
    if (held) withdrawActiveRun(projectId, held);
    hosting?.();
    hosting = undefined;
    if (notify && releasing === generation) changed(undefined);
  }

  const loadManifestFiles = () => readStoreFiles(store, path => MANIFEST_READ_PATHS.includes(path));
  const readManifestFiles = async () => (await loadManifestFiles()).files;

  /** Start a run (inside `serialize`). */
  async function launch(requested: number) {
    let modules: RunTargetModules;
    try {
      modules = await load.runTargets();
    } catch (error) {
      // A chunk of an earlier deploy: the ONE guarded recovery (reload, or the "new version" notice), said as itself.
      const stale = staleClientDecline(error);
      if (!stale) throw error;
      return { ok: false as const, ...stale, declined: [] };
    }
    const [{ startRun, RUN_TARGETS }, { serveRuntimeToolsFromThisTab }] = modules;
    const progress = openProgress?.();
    const result = await startRun(null, {
      projectId,
      // Only a server workspace is a platform project; a local one has an id the platform would refuse (403).
      ...(store.kind === 'server' ? { platformProjectId: projectId } : {}),
      loadManifestFiles,
      loadFiles: () => readStoreFiles(store, path => !isGeneratedPath(path)),
      ...(progress ? { progress } : {}),
    }, { requested: true, targets: [RUN_TARGETS.browser] });
    if (!result.ok) {
      const [first] = result.declined;
      // This application's own starts wait for one another, so what replaced this one is another app's: nothing of this one is coming up.
      const taken = first?.code === 'superseded';
      // The decline's own words (what threw, which service) travel with its code: the surface words the code and shows them.
      return { ok: false as const, code: first?.code ?? 'runtimeUnavailable', ...(first?.detail ? { detail: first.detail } : {}), ...(taken ? { taken } : {}), declined: result.declined };
    }
    if (requested !== generation) {
      await result.session.stop();
      return { ok: false as const, code: 'superseded' as const };
    }
    session = result.session;
    publishActiveRun({ projectId, ...(siteId !== undefined && { siteId }), session, declined: result.declined, blueprint: null });
    const unserve = serveRuntimeToolsFromThisTab();
    const unregister = registerRunRestart(projectId, { restart: restartForAgents, manifestFiles: readManifestFiles, stop: async () => { await stopRun(); } }, siteId);
    hosting = () => { unserve(); unregister(); };
    unsubscribe = session.onState(() => changed(session));
    changed(session);
    return status();
  }

  /** Stop the held run and start it again, so it reads the manifest as it is now (an agent team added). */
  function restartForAgents(): Promise<boolean> {
    const requested = generation;
    return serialize(async () => {
      if (requested !== generation || !session) return false;
      await release(true);
      return (await launch(requested)).ok;
    });
  }

  function stopRun() {
    return serialize(async () => {
      try {
        await release(true);
        return status();
      } catch (error) {
        return { ok: false as const, code: 'stopFailed', detail: toolErrorMessage(error, 'Stopping the application failed.') };
      }
    });
  }

  return {
    status,
    writeManifest(source: string) {
      return serialize(async () => {
        let manifestModule: ManifestModule;
        try {
          manifestModule = await load.manifest();
        } catch (error) {
          const stale = staleClientDecline(error);
          if (!stale) throw error;
          return { ok: false as const, ...stale };
        }
        const { parseManifest, describeManifestIssue } = manifestModule;
        const { manifest, issues } = parseManifest(source);
        const issue = issues.find(item => item.severity === 'error');
        if (issue || !manifest) return { ok: false as const, code: 'invalidSpec', detail: issue ? describeManifestIssue(issue) : 'Expected a v1 application manifest.' };
        try {
          await store.write(MANIFEST_PATH, source);
        } catch (error) {
          return { ok: false as const, code: 'workspaceWriteFailed', detail: toolErrorMessage(error, 'Saving the application manifest failed.') };
        }
        notifyWorkspaceFilesChanged(store.id, [MANIFEST_PATH]);
        return { ok: true as const, path: MANIFEST_PATH };
      });
    },
    start() {
      const requested = generation;
      return serialize(async () => {
        if (requested !== generation) return { ok: false as const, code: 'superseded' as const };
        // A run with no services (an agents-only app) is live while held: starting it again would drop its workforce.
        if (session) {
          const services = session.services();
          if (services.length === 0 || (applicationPreviewOf(services).phase !== 'failed' && services.some(service => service.state === 'live' || service.state === 'starting'))) {
            changed(session);
            return status();
          }
        }
        if (session) await release(false);
        return launch(requested);
      });
    },
    restart(serviceId: string) {
      return serialize(async () => {
        if (!session) return { ok: false as const, code: 'notRunning' };
        if (!session.services().some(service => service.id === serviceId)) return { ok: false as const, code: 'unknownService', serviceId };
        try {
          await session.restart(serviceId);
        } catch (error) {
          return { ok: false as const, code: 'serviceRestartFailed', detail: toolErrorMessage(error, 'Restarting the service failed.') };
        }
        return status();
      });
    },
    stop: stopRun,
    async detach() {
      generation++;
      unsubscribe?.();
      unsubscribe = undefined;
      await release(false);
    },
  };
}
