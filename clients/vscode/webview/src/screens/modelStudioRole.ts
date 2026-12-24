/**
 * The person's workspace role for the Model Studio's role gates, as the host's `modelStudio.role`
 * frame says it. The panel posts `init` first (never waiting on the network) and this frame when
 * its role read resolves, and again after a workspace switch. A missing or unknown role name reads
 * as UNKNOWN (undefined), which leaves every gated action enabled.
 *
 * The store listens from module load (the screen module is imported eagerly by `WorkspaceApp`), so
 * a frame that lands before the screen mounts is kept, not lost.
 */
import { useSyncExternalStore } from 'react';
import { parseTenantRole, type TenantRoleName } from '@builderforce/tenant-role';
import { MODEL_STUDIO_ROLE_FRAME, type ModelStudioRoleFrame } from '../../../src/panels/bridgeProtocol';
import { onHostMessage } from '../bridge/vscodeBridge';

export interface ModelStudioRoleStore {
  get(): TenantRoleName | undefined;
  subscribe(listener: () => void): () => void;
}

type FrameSubscribe = (type: string, listener: (frame: ModelStudioRoleFrame) => void) => () => void;

export function createModelStudioRoleStore(subscribeFrames: FrameSubscribe = onHostMessage): ModelStudioRoleStore {
  let role: TenantRoleName | undefined;
  const listeners = new Set<() => void>();
  subscribeFrames(MODEL_STUDIO_ROLE_FRAME, (frame) => {
    // A name this build does not know reads as unknown.
    role = (parseTenantRole(frame.tenantRole) ?? undefined) as TenantRoleName | undefined;
    for (const listener of [...listeners]) listener();
  });
  return {
    get: () => role,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

const store = createModelStudioRoleStore();

/** The latest role the host sent; undefined until it says (unknown ⇒ gates enabled). */
export function useModelStudioRole(roles: ModelStudioRoleStore = store): TenantRoleName | undefined {
  return useSyncExternalStore(roles.subscribe, roles.get, roles.get);
}
