/**
 * Binds the launcher environment source to the webview bridge and registers it with the canvas's
 * `EnvironmentRegistry`, at webview startup (`main.tsx`): from then on the Environments panel lists the editor's
 * launcher runs beside the browser's, and follows each `environments.frame` the host pushes.
 */
import { registerEnvironmentSource } from '@/lib/runTarget/environmentRegistry';
import { LAUNCHER_ENVIRONMENTS_FRAME, type LauncherEnvironmentsFrame } from '../../../src/panels/bridgeProtocol';
import { onHostMessage, post, request } from '../bridge/vscodeBridge';
import { createLauncherEnvironmentSource } from './launcherEnvironmentSource';

export function registerBridgeLauncherSource(): () => void {
  const source = createLauncherEnvironmentSource({
    sync: () => post('environments.sync'),
    command: async (envId, command, serviceId) => {
      await request('environments.command', { envId, command, ...(serviceId ? { serviceId } : {}) });
    },
  });
  const offFrames = onHostMessage<LauncherEnvironmentsFrame>(LAUNCHER_ENVIRONMENTS_FRAME, (frame) => source.receive(frame.environments));
  const offSource = registerEnvironmentSource(source);
  // A launcher already running when this panel opened: ask for it rather than wait for the next change.
  source.sync();
  return () => {
    offFrames();
    offSource();
  };
}
