import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** The `/admin` query parameter that opens the workspace detail drawer over any panel. */
export const TENANT_DETAIL_PARAM = 'tenant';

/** The optional drawer tab to open on (`overview` when absent). */
export const TENANT_DETAIL_TAB_PARAM = 'tenantTab';

/** The drawer's tabs, in order. Labels: `admin.tenantDetail.tabs.<id>`. */
export const TENANT_DETAIL_TABS = ['overview', 'billing', 'costs', 'members'] as const;
export type TenantDetailTab = (typeof TENANT_DETAIL_TABS)[number];

/** Reads the open workspace id from the URL (`null` when the drawer is closed). */
export function useTenantDetailId(): number | null {
  const searchParams = useSearchParams();
  const raw = searchParams?.get(TENANT_DETAIL_PARAM);
  const id = raw ? Number(raw) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Reads the drawer tab from the URL (`overview` when absent or unknown). */
export function useTenantDetailTab(): TenantDetailTab {
  const raw = useSearchParams()?.get(TENANT_DETAIL_TAB_PARAM);
  return (TENANT_DETAIL_TABS as readonly string[]).includes(raw ?? '') ? (raw as TenantDetailTab) : 'overview';
}

/**
 * Opens the drawer for `tenantId` on `tab` (or, with `null`, closes it and forgets the tab). It
 * keeps the current admin `tab` / `sub`, so the drawer opens over whichever panel launched it.
 */
export function useOpenTenantDetailTab(): (tenantId: number | null, tab?: TenantDetailTab) => void {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return useCallback((tenantId: number | null, tab?: TenantDetailTab) => {
    const next = new URLSearchParams(searchParams?.toString() ?? '');
    if (tenantId == null) next.delete(TENANT_DETAIL_PARAM);
    else next.set(TENANT_DETAIL_PARAM, String(tenantId));
    if (tenantId == null || !tab || tab === 'overview') next.delete(TENANT_DETAIL_TAB_PARAM);
    else next.set(TENANT_DETAIL_TAB_PARAM, tab);
    const query = next.toString();
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [router, pathname, searchParams]);
}

/**
 * Opens (or, with `null`, closes) the workspace detail drawer. It keeps the current
 * admin `tab` / `sub`, so the drawer opens over whichever panel launched it.
 */
export function useOpenTenantDetail(): (tenantId: number | null) => void {
  const open = useOpenTenantDetailTab();
  return useCallback((tenantId: number | null) => open(tenantId), [open]);
}
