import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers/app';
import { browserJobIssue, type BrowserJobs } from './browserJobs';

const spec = (services: ApplicationSpec['services']): ApplicationSpec => ({ projectId: '7', services });
const web = { id: 'web', type: 'application', runtime: 'node', command: 'node', args: ['web.js'], port: 4300 } as ApplicationSpec['services'][number];
const worker = { id: 'worker', type: 'application', runtime: 'node', command: 'node', args: ['worker.js'] } as ApplicationSpec['services'][number];
const nightly = (job: Record<string, unknown>) => ({ nightly: { schedule: '0 3 * * *', ...job } }) as unknown as BrowserJobs;

describe('browserJobIssue', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { locks: {} });
    vi.stubGlobal('indexedDB', {});
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('accepts a direct Node command and an HTTP invoke of a Node service with a port', () => {
    expect(browserJobIssue(nightly({ run: { service: 'worker', command: 'node job.js' } }), spec([worker]))).toBeUndefined();
    expect(browserJobIssue(nightly({ invoke: { service: 'web', path: '/cron' } }), spec([web]))).toBeUndefined();
  });

  it('declines an always-on job: it needs a persistent host', () => {
    expect(browserJobIssue(nightly({ availability: 'always-on', run: { service: 'worker', command: 'node job.js' } }), spec([worker])))
      .toBe('jobs.nightly: always-on scheduling requires a persistent host');
  });

  it('declines a job whose service is missing or not Node', () => {
    expect(browserJobIssue(nightly({ run: { service: 'missing', command: 'node job.js' } }), spec([worker])))
      .toBe('jobs.nightly: a Node service is required');
    const python = { ...worker, id: 'py', runtime: 'python' } as ApplicationSpec['services'][number];
    expect(browserJobIssue(nightly({ run: { service: 'py', command: 'python job.py' } }), spec([python])))
      .toBe('jobs.nightly: a Node service is required');
  });

  it('declines an invoke of a service with no HTTP port', () => {
    expect(browserJobIssue(nightly({ invoke: { service: 'worker', path: '/cron' } }), spec([worker])))
      .toBe('jobs.nightly: the invoked service has no HTTP port');
  });

  it('declines a command that needs a shell to run', () => {
    expect(browserJobIssue(nightly({ run: { service: 'worker', command: 'node a.js && node b.js' } }), spec([worker])))
      .toBe('jobs.nightly: a directly executable command is required');
  });

  it('declines when the page cannot hold a fenced scheduler lease', () => {
    vi.stubGlobal('navigator', {});
    expect(browserJobIssue(nightly({ run: { service: 'worker', command: 'node job.js' } }), spec([worker])))
      .toBe('jobs.nightly: Web Locks and IndexedDB are required');
  });
});
