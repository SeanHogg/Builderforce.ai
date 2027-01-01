/**
 * What the editor's signed-in role may push, read from the workspace token the sync already sends
 * (the cached one: no request of its own). The rule is `createDevicePushGate`, shared with the web
 * client and Rovr.
 */
import { tryDecodeJwtPayload } from "@builderforce/hs256-jwt";
import { createDevicePushGate, type DevicePushPermit } from "@builderforce/tenant-role";

export function createEditorPushGate(jwt: () => Promise<string | undefined>): () => Promise<DevicePushPermit> {
  const gate = createDevicePushGate();
  return async () => {
    const token = await jwt();
    return gate({ token, role: token ? tryDecodeJwtPayload<{ role?: string }>(token)?.role : undefined });
  };
}
