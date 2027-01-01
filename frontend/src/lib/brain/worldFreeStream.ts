import { createFreeAutoStream, type BrainStreamFn, type BrainTransport } from '@seanhogg/builderforce-brain-embedded';
import { reportWorldFreeHandoff } from '../localFirst/worldFreeConsent';
import { browserPageEngines, refuseNetwork, webLocalSuccess } from './localFirst';

export function worldFreeStream(transport: BrainTransport, projectId: number, allowed: () => boolean): BrainStreamFn {
  const engines = browserPageEngines();
  return createFreeAutoStream({
    transport, projectId, allowed,
    localSuccess: webLocalSuccess,
    fetch: engines.fetch(refuseNetwork),
    probes: () => engines.probe(),
    onSend: reason => reportWorldFreeHandoff(projectId, reason),
  });
}
