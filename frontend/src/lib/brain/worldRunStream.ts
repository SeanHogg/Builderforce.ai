import { resolveBrainStream, type BrainConfig, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { isLocalModelRef } from '@seanhogg/builderforce-local-inference';
import { webSignedIn } from '../localFirst/webInferenceMode';
import { webInferencePolicyFor } from '../localFirst/webRequestGate';
import { worldAutoPreference, worldConsentScope, worldFreeConsent } from '../localFirst/worldFreeConsent';

interface WorldSelection {
  projectId?: number | null;
  model?: string;
  modelStrict?: boolean;
  routingMode?: 'auto' | 'byo_pool';
  persistence?: 'local' | 'server';
}

type Route = 'connected' | 'device' | 'free';

/** Model and account picks keep their existing rules. A project preference is for Auto only. */
function initialRoute(selection: WorldSelection, projectId: number | null): Route {
  const policy = webInferencePolicyFor(webSignedIn());
  if (!policy.snapshot.gatewayInference) return 'device';
  if (selection.modelStrict && selection.model && isLocalModelRef(selection.model)) return 'device';
  if (selection.modelStrict || selection.routingMode === 'byo_pool' || policy.mode === 'specific') return 'connected';
  const choice = worldAutoPreference(projectId);
  if (choice === 'free' && selection.persistence !== 'local' && worldFreeConsent(projectId)) return 'free';
  if (choice || policy.chosen === false) return 'device';
  return 'connected';
}

export function worldRunStream(config: Pick<BrainConfig, 'transport' | 'stream'>, selection: WorldSelection = {}): BrainStreamFn {
  return bindWorldRun(config, selection).stream;
}

/** A run may lose gateway access, but a login or another tab cannot grant it mid-turn. */
export function bindWorldRun(config: Pick<BrainConfig, 'transport' | 'stream'>, selection: WorldSelection) {
  const connected = resolveBrainStream(config);
  const projectId = selection.projectId ?? null;
  let route = initialRoute(selection, projectId);
  const scope = route === 'free' ? worldConsentScope(projectId) : null;
  let local: Promise<BrainStreamFn> | undefined;
  let free: Promise<BrainStreamFn> | undefined;
  const allowsFree = () => {
    if (!scope || scope !== worldConsentScope(projectId) || !worldFreeConsent(projectId)) route = 'device';
    return route === 'free';
  };
  const allowsConnected = () => {
    if (route === 'connected' && initialRoute(selection, projectId) !== 'connected') route = 'device';
    return route === 'connected';
  };
  const stream: BrainStreamFn = async (options, handlers) => {
    if (allowsConnected()) return connected(options, handlers);
    if (route === 'free' && projectId !== null && allowsFree() && !isLocalModelRef(options.model)) {
      free ??= import('./worldFreeStream').then(({ worldFreeStream }) =>
        worldFreeStream(config.transport, projectId, allowsFree));
      return (await free)(options, handlers);
    }
    local ??= import('./localFirst').then(({ createBrowserLocalFirstStream }) =>
      createBrowserLocalFirstStream(config.transport, { deviceOnly: true }));
    return (await local)(options, handlers);
  };
  return { stream, allowsConnected };
}
