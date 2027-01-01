import { useCallback } from 'react';
import type { AuthUser } from './types';
import { useAuth } from './AuthContext';
import { isFreelancerAllowedPath, isSalesAllowedPath } from './navGroups';
import { classifyShell } from './shellRouting';

type AccountType = AuthUser['accountType'];

/** The account types that may open part of the app only: what they may, and the page they are sent to from the rest. */
const RESTRICTED: Partial<Record<NonNullable<AccountType>, { allows(pathname: string): boolean; home: string }>> = {
  freelancer: { allows: isFreelancerAllowedPath, home: '/freelancer/dashboard' },
  sales: { allows: isSalesAllowedPath, home: '/sales' },
};

/**
 * Where this account is sent instead of `pathname`; null ⇒ it may open it. THE rule of the route guard, and of every control that
 * leads somewhere: one that the guard would turn back is not drawn. Public pages are open to everybody.
 */
export function refusedTo(accountType: AccountType, pathname: string): string | null {
  const limits = accountType && RESTRICTED[accountType];
  return limits && classifyShell(pathname) === 'app' && !limits.allows(pathname) ? limits.home : null;
}

/** `refusedTo` for the person who is here. */
export function useRefusal(): (pathname: string) => string | null {
  const { isAuthenticated, user } = useAuth();
  const accountType = isAuthenticated ? user?.accountType : undefined;
  return useCallback((pathname) => refusedTo(accountType, pathname), [accountType]);
}
