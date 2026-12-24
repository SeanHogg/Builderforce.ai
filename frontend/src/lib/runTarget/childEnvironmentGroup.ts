import type { ApplicationRuntime } from '@seanhogg/builderforce-webcontainers/app';
import { bootChildPreviewRuntime, previewRelayHost } from '@/lib/browserRuntime/previewRuntime';
import type { RunProgress } from './runProgress';
import { watchSessionStages } from './serviceStages';
import { PER_APP_PREVIEW_ORIGINS } from '@/lib/browserRuntime/previewRuntimeOptions';
import { recordedFailure } from '@/lib/reportError';
import { browserRunSession } from './browserRunSession';
import type { ChildEnvironment } from './childEnvironmentPlan';
import { closedLogStream, type RunSession, type TargetRunSession } from './runTarget';

/** One group is owned by one parent application. Both launch rollback and parent
 * disposal close every guest process and its relay, even if a child is still booting. */
export function childEnvironmentGroup(projectId: string, nodes: ChildEnvironment[], progress?: RunProgress) {
  const sessions = new Map<string, RunSession>();
  const stops = new Map<string, () => Promise<void>>();
  const closed = new Set<string>();

  function stopped(path: string) {
    return [...closed].some(prefix => !prefix || path === prefix || path.startsWith(prefix + '/'));
  }

  async function stopTree(path: string) {
    closed.add(path);
    const found = [...stops.entries()].filter(([key]) => !path || key === path || key.startsWith(path + '/')).reverse();
    const results = await Promise.allSettled(found.map(([, stop]) => stop()));
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
  }

  async function startNode(node: ChildEnvironment, path: string) {
    if (stopped(path)) throw new Error('Child environment stopped during launch');
    const app = await import('@seanhogg/builderforce-webcontainers/app');
    // The same stages as the parent's (`browserRunTarget`), named by the child's path.
    progress?.stage({ stage: 'preparing', what: 'runtime', host: previewRelayHost(), environment: path });
    const runtime = await bootChildPreviewRuntime(projectId, path);
    if (stopped(path)) { runtime.dispose(); throw new Error('Child environment stopped during boot'); }
    let application: ApplicationRuntime | undefined;
    try {
      runtime.writeTree(node.files);
      progress?.stage({ stage: 'preparing', what: 'mounted', count: Object.keys(node.files).length, environment: path });
      application = app.startApplicationRuntime(node.spec, { runtime, providers: [app.createNodeProvider(runtime)] });
      const exposed = new Set(node.spec.ingress?.routes.map(route => route.serviceId));
      const { session } = browserRunSession(application, undefined, exposed, runtime);
      sessions.set(path, session);
      // Its services' stages and output, as `<path>/<service>` (the ids the parent session lists them under).
      // The watch ends with the session and, explicitly, with the group's disposer (stop, expiry, launch rollback).
      const stopWatching = progress
        ? watchSessionStages(session, application, progress, {
          scope: path,
          commandOf: (id) => node.spec.services.find((service) => service.id === id)?.command,
          urlOf: (id) => session.url(id),
        })
        : undefined;
      let disposal: Promise<void> | undefined;
      const timer = setTimeout(() => {
        void stopTree(path).catch(recordedFailure('Stopping an expired child environment', undefined));
      }, node.budget.wallSeconds * 1000);
      stops.set(path, () => {
        clearTimeout(timer);
        stopWatching?.();
        return disposal ??= session.stop().finally(() => runtime.dispose());
      });
      await application.start();
      if (stopped(path)) throw new Error('Child environment stopped during startup');
      for (const descendant of node.children) await startNode(descendant, path + '/' + descendant.name);
    } catch (error) {
      if (stops.has(path)) await stopTree(path);
      else { try { await application?.dispose(); } finally { runtime.dispose(); } }
      throw error;
    }
  }

  return {
    async start() {
      if (!PER_APP_PREVIEW_ORIGINS) throw new Error('Nested environments require isolated preview origins');
      try {
        for (const node of nodes) await startNode(node, node.name);
      } catch (error) { await stopTree(''); throw error; }
    },
    dispose: () => stopTree(''),
    /** Surface child services through the same Run controls and logs as parent services. */
    attach(parent: TargetRunSession): TargetRunSession {
      function service(id: string): [RunSession | undefined, string] {
        const cut = id.lastIndexOf('/');
        return cut < 0 ? [parent, id] : [sessions.get(id.slice(0, cut)), id.slice(cut + 1)];
      }
      return {
        ...parent,
        services: () => [...parent.services(), ...[...sessions].flatMap(([path, session]) =>
          session.services().map(s => ({ ...s, id: path + '/' + s.id, label: path + '/' + s.id })))],
        url: id => { const [session, key] = service(id); return session?.url(key); },
        restart: id => { const [session, key] = service(id); return session?.restart(key) ?? Promise.resolve(); },
        logs: id => {
          if (!id) return parent.logs();
          const [session, key] = service(id);
          if (!session) return closedLogStream();
          return session.logs(key).pipeThrough(new TransformStream({
            transform(line, controller) { controller.enqueue({ ...line, serviceId: id }); },
          }));
        },
        onState(listener) {
          const off = [parent, ...sessions.values()].map(session => session.onState(listener));
          return () => off.forEach(remove => remove());
        },
      };
    },
  };
}
