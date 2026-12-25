import { useTranslations } from 'next-intl';
import { usePermission, type CAPABILITIES, type Capability } from '@/lib/rbac';

/*
 * No `'use client'`: a hook module marks no boundary (the `lib/useRoleText.ts` convention).
 */

/** A capability whose minimum role is Developer — the tier whose hint is worded once, `common.requiresDeveloperRole`. */
export type DeveloperCapability = CapabilityFor<'developer'>;

/** A capability whose minimum role is Manager — worded once as `common.requiresManagerRole`. */
export type ManagerCapability = CapabilityFor<'manager'>;

type CapabilityFor<Role extends string> = { [K in Capability]: (typeof CAPABILITIES)[K] extends Role ? K : never }[Capability];

/** Whether the control may act, and the `title` it shows when it may not. */
export interface ControlGate {
  allowed: boolean;
  title: string | undefined;
}

/**
 * The gate a single Developer-only control reads for itself — the RBAC convention (DISABLED with
 * the role it needs as its tooltip, never hidden), decided from {@link usePermission}, so no
 * caller passes a `canX` down. An UNKNOWN role (rendered outside an AuthProvider, as in a host
 * that has no session to read) leaves the control enabled: the server is the authority, and its
 * refusal reaches the person as the same sentence through the transport (`errors/roleRefusal`).
 * The Model Studio's `useStudioRoleGate` is the same rule over the Studio's host port.
 */
export function useDeveloperGate(capability: DeveloperCapability): ControlGate {
  return useControlGate(capability, 'requiresDeveloperRole');
}

/** {@link useDeveloperGate} for a control that requires the Manager role. */
export function useManagerGate(capability: ManagerCapability): ControlGate {
  return useControlGate(capability, 'requiresManagerRole');
}

function useControlGate(capability: Capability, hint: 'requiresDeveloperRole' | 'requiresManagerRole'): ControlGate {
  const { allowed, role } = usePermission(capability);
  const t = useTranslations('common');
  const open = allowed || role === undefined;
  return { allowed: open, title: open ? undefined : t(hint) };
}
