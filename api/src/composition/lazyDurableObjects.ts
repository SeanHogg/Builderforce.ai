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
 * Entry wiring, not a Durable Object of its own — so it lives with the composition root.
 */
import type { Env } from '../env';

type FetchAlarmObject = Required<Pick<DurableObject, 'fetch' | 'alarm'>>;

const lazy = (load: () => Promise<new (state: DurableObjectState, env: Env) => FetchAlarmObject>) =>
  class implements DurableObject {
    declare readonly '__DURABLE_OBJECT_BRAND': never;
    private instance?: Promise<FetchAlarmObject>;

    constructor(private readonly state: DurableObjectState, private readonly env: Env) {}

    /** The real object, built on first use. A failed load/construct is retried on the next call, not remembered. */
    private real(): Promise<FetchAlarmObject> {
      return this.instance ??= load()
        .then((Impl) => new Impl(this.state, this.env))
        .catch((error: unknown) => { this.instance = undefined; throw error; });
    }

    async fetch(request: Request): Promise<Response> { return (await this.real()).fetch(request); }

    async alarm(info?: AlarmInvocationInfo): Promise<void> { return (await this.real()).alarm(info); }
  };

export const CloudRunnerDO = lazy(() => import('../infrastructure/relay/CloudRunnerDO').then((m) => m.CloudRunnerDO));
export const AnalysisRunnerDO = lazy(() => import('../infrastructure/relay/AnalysisRunnerDO').then((m) => m.AnalysisRunnerDO));
export const MediaJobDO = lazy(() => import('../infrastructure/relay/MediaJobDO').then((m) => m.MediaJobDO));
export const ProjectEvermindCoordinatorDO = lazy(() => import('../infrastructure/relay/ProjectEvermindCoordinatorDO').then((m) => m.ProjectEvermindCoordinatorDO));
export const SessionScheduleDO = lazy(() => import('../infrastructure/relay/SessionScheduleDO').then((m) => m.SessionScheduleDO));
