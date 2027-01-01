import { resolveBrainStream, type BrainConfig, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { webSignedIn } from '../localFirst/webInferenceMode';
import { webInferencePolicyFor } from '../localFirst/webRequestGate';

/** A run may lose gateway access, but a login or another tab cannot grant it mid-turn. */
export function worldRunStream(config: Pick<BrainConfig, 'transport' | 'stream'>): BrainStreamFn {
  const connected = resolveBrainStream(config);
  const allowsGateway = () => webInferencePolicyFor(webSignedIn()).snapshot.gatewayInference;
  let deviceOnly = !allowsGateway();
  let local: Promise<BrainStreamFn> | undefined;
  return async (options, handlers) => {
    deviceOnly ||= !allowsGateway();
    if (!deviceOnly) return connected(options, handlers);
    local ??= import('./localFirst').then(({ createBrowserLocalFirstStream }) =>
      createBrowserLocalFirstStream(config.transport, { deviceOnly: true }));
    return (await local)(options, handlers);
  };
}
