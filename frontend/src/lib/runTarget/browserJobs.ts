import type { PreviewRuntime } from '@seanhogg/builderforce-webcontainers';
import {
  acceptsNodeService, collectTriggers, createJobScheduler, parseDuration, splitCommandLine,
  type AppManifest, type ApplicationSpec, type JobScheduler, type JobSpec,
  type RuntimeProvider, type ServiceStartContext,
} from '@seanhogg/builderforce-webcontainers/app';
import { claimRuntimeLease } from '@seanhogg/builderforce-webcontainers/recovery';
import { readLocalJson, writeLocalJson } from '@/lib/storage';
import { recordedFailure } from '@/lib/reportError';

export type BrowserJobs = NonNullable<AppManifest['jobs']>;

function command(job: JobSpec, port?: number): string[] {
  if (job.run) {
    const line = splitCommandLine(job.run.command);
    return line.kind === 'argv' ? line.argv : [];
  }
  // The HTTP client runs inside the service's filesystem, process and port policy.
  // No URL or headers from the workspace can select another origin.
  const options = { hostname: '127.0.0.1', port, method: job.invoke.method ?? 'POST', path: job.invoke.path };
  return ['node', '-e', "const r=require('node:http').request(" + JSON.stringify(options) +
    ",s=>{s.resume();s.on('end',()=>{process.exitCode=s.statusCode>=200&&s.statusCode<300?0:1})});r.on('error',()=>{process.exitCode=1});r.end()"];
}

const serviceOf = (job: JobSpec) => (job.run ?? job.invoke).service;

export function browserJobIssue(jobs: BrowserJobs, spec: ApplicationSpec): string | undefined {
  for (const [id, job] of Object.entries(jobs)) {
    const service = spec.services.find(s => s.id === serviceOf(job));
    const path = 'jobs.' + id;
    if (job.availability === 'always-on') return path + ': always-on scheduling requires a persistent host';
    if (!service || service.runtime !== 'node') return path + ': a Node service is required';
    if (job.invoke && !service.port) return path + ': the invoked service has no HTTP port';
    const [program, ...args] = command(job, service.port);
    if (!program) return path + ': a directly executable command is required';
    const acceptance = acceptsNodeService({ ...service, command: program, args });
    if (!acceptance.ok) return path + ': ' + acceptance.reason;
    if (!globalThis.navigator?.locks || !globalThis.indexedDB) return path + ': Web Locks and IndexedDB are required';
  }
}

/** Hold one scheduler lease per project and environment. All processes inherit the target service's grants. */
export async function prepareBrowserJobs(projectId: string, environment: string, jobs: BrowserJobs, runtime: PreviewRuntime) {
  const scope = JSON.stringify([projectId, environment]);
  const lease = await claimRuntimeLease(navigator.locks, 'manifest-jobs:' + scope);
  // The runtime lease accepts one takeover listener. Every scheduled job must wake on transfer.
  const onOwner = new Set<() => void>();
  lease.onOwner(() => onOwner.forEach(wake => wake()));
  const sharedLease = {
    get state() { return lease.state; },
    assertFence: (token: number) => lease.assertFence(token),
    onOwner: (wake: () => void) => { onOwner.add(wake); },
    release: () => lease.release(),
  };
  const contexts = new Map<string, ServiceStartContext>();
  const specs = new Map<string, ApplicationSpec['services'][number]>();
  const processes = new Set<ReturnType<PreviewRuntime['run']>>();
  const schedulers: JobScheduler[] = [];
  let disposed = false;
  try {
    for (const trigger of collectTriggers({ version: 1, jobs })) {
      const job = jobs[trigger.target]!;
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(job)));
      const revision = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      const key = 'builderforce.scheduler.' + JSON.stringify([projectId, environment, trigger.id, revision]);
      const cursor = readLocalJson<number>(key) ?? Date.now();
      if (lease.state.kind === 'owner' && !writeLocalJson(key, cursor)) throw Error('Cannot persist scheduler state for ' + trigger.id);
      const scheduler = createJobScheduler({
        triggers: [trigger], since: new Date(cursor), lease: sharedLease,
        async onFire(_, due, signal) {
          const ctx = contexts.get(serviceOf(job));
          if (disposed || !ctx || signal.aborted || ctx.signal.aborted) return;
          const previous = readLocalJson<number>(key);
          if (previous !== null && due.getTime() <= previous) return;
          if (!writeLocalJson(key, due.getTime())) throw Error('Cannot persist the scheduled fire');
          const target = specs.get(serviceOf(job));
          if (!target) throw Error('Scheduled service is unavailable: ' + serviceOf(job));
          const [program, ...args] = command(job, target.port);
          const options = { cwd: target.root ?? '/', env: ctx.env, identity: ctx.security };
          const child = runtime.run(program!, args, options);
          processes.add(child);
          const kill = () => child.killTree ? child.killTree() : child.kill('SIGKILL');
          const timeout = setTimeout(kill, job.timeout ? parseDuration(job.timeout) : 60_000);
          signal.addEventListener('abort', kill, { once: true });
          try {
            const read = child.combinedOutput.pipeTo(new WritableStream({ write: () => undefined }));
            const [code] = await Promise.all([child.wait(), read]);
            if (code !== 0) throw Error(trigger.id + ' exited with ' + code);
          } finally {
            clearTimeout(timeout);
            signal.removeEventListener('abort', kill);
            processes.delete(child);
          }
        },
        onError: error => recordedFailure('Running scheduled job ' + trigger.id, undefined)(error),
      });
      if (scheduler.invalid.length) throw Error(trigger.id + ': ' + scheduler.invalid[0]!.reason);
      schedulers.push(scheduler);
    }
  } catch (error) {
    await lease.release();
    throw error;
  }
  return {
    provider(node: RuntimeProvider): RuntimeProvider {
      return { ...node, start(service, ctx) {
        specs.set(service.id, service);
        contexts.set(service.id, ctx);
        return node.start(service, ctx);
      } };
    },
    start() { if (!disposed) schedulers.forEach(scheduler => scheduler.start()); },
    async dispose() {
      if (disposed) return;
      disposed = true;
      onOwner.clear();
      schedulers.forEach(scheduler => scheduler.stop());
      for (const child of processes) {
        if (child.killTree) child.killTree();
        else child.kill('SIGKILL');
      }
      await lease.release();
    },
  };
}
