/**
 * Startup-light shells for the alarm-driven Durable Objects the API Worker exports.
 *
 * Each real class (CloudRunnerDO, AnalysisRunnerDO, MediaJobDO, ProjectEvermindCoordinatorDO)
 * statically reaches a large slice of the application — the runtime/brain services, the builtin
 * MCP catalog, the repo-analysis pipeline. Exported directly from the entry, all of it is
 * evaluated at Worker startup, and Cloudflare rejects a deploy whose startup exceeds its CPU
 * limit (code 10021). These shells keep the class NAMES wrangler binds to, and load + construct
 * the real implementation on the instance's first `fetch`/`alarm` (once per instance; the module
 * itself once per isolate). Behaviour is the real class's: every call is forwarded unchanged.
 */
import type { Env } from '../../env';

interface FetchAlarmObject {
  fetch(request: Request): Promise<Response>;
  alarm(): Promise<void>;
}

type FetchAlarmClass = new (state: DurableObjectState, env: Env) => FetchAlarmObject;

function lazyFetchAlarmObject(load: () => Promise<FetchAlarmClass>) {
  return class LazyDurableObject implements DurableObject {
    declare readonly '__DURABLE_OBJECT_BRAND': never;
    private instance: Promise<FetchAlarmObject> | undefined;

    constructor(private readonly state: DurableObjectState, private readonly env: Env) {}

    private real(): Promise<FetchAlarmObject> {
      this.instance ??= load().then((Impl) => new Impl(this.state, this.env));
      // A failed load/construct is retried on the next call rather than remembered.
      this.instance.catch(() => { this.instance = undefined; });
      return this.instance;
    }

    async fetch(request: Request): Promise<Response> {
      return (await this.real()).fetch(request);
    }

    async alarm(): Promise<void> {
      return (await this.real()).alarm();
    }
  };
}

export const CloudRunnerDO = lazyFetchAlarmObject(
  async () => (await import('./CloudRunnerDO')).CloudRunnerDO,
);
export const AnalysisRunnerDO = lazyFetchAlarmObject(
  async () => (await import('./AnalysisRunnerDO')).AnalysisRunnerDO,
);
export const MediaJobDO = lazyFetchAlarmObject(
  async () => (await import('./MediaJobDO')).MediaJobDO,
);
export const ProjectEvermindCoordinatorDO = lazyFetchAlarmObject(
  async () => (await import('./ProjectEvermindCoordinatorDO')).ProjectEvermindCoordinatorDO,
);
