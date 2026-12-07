import type { ManagedAgentHostRequestStatus } from '@/lib/adminApi';

/** Every request status, in queue order — the filter options and the status badge copy. */
export const MANAGED_HOST_STATUSES: readonly ManagedAgentHostRequestStatus[] = ['pending', 'provisioning', 'active', 'cancelled', 'failed'];

/**
 * The operator moves a request along the API's provisioning path (`PROVISION_NEXT` in
 * `managedAgentHostSubscription.ts`): pending → provisioning → active | failed.
 * `destructive` actions go through the confirm modal; the rest arm inline.
 * Keys are under `admin.managedAgentHosts`.
 */
export interface ManagedHostAction {
  from: ManagedAgentHostRequestStatus;
  to: ManagedAgentHostRequestStatus;
  labelKey: string;
  hintKey: string;
  destructive: boolean;
  /** Marking a request active links the AgentHost that now serves it. */
  needsAgentHostId: boolean;
}

export const MANAGED_HOST_ACTIONS: readonly ManagedHostAction[] = [
  { from: 'pending', to: 'provisioning', labelKey: 'actionProvision', hintKey: 'actionProvisionHint', destructive: false, needsAgentHostId: false },
  { from: 'provisioning', to: 'active', labelKey: 'actionActivate', hintKey: 'actionActivateHint', destructive: false, needsAgentHostId: true },
  { from: 'provisioning', to: 'failed', labelKey: 'actionFail', hintKey: 'actionFailHint', destructive: true, needsAgentHostId: false },
];

export const statusKey = (status: string) => `status.${status}`;

/** The workspace's add-on (entitlement) states, as `addOnStatus.<status>`. */
export const ADD_ON_STATUSES = ['active', 'past_due', 'cancelled'] as const;
