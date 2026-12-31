'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { clearPendingWords, setPendingWordsOwner } from '@seanhogg/builderforce-brain-embedded/pendingWords';
import type { AuthUser, Tenant } from './types';
import {
  clearSession,
  getStoredTenant,
  getStoredTenantToken,
  getStoredUser,
  getStoredWebToken,
  isSessionStorageKey,
  persistSession,
  persistTenantSession,
  SESSION_RENEWED_EVENT,
} from './auth';
import {
  getTenantToken,
  getMyTenants,
  login as apiLogin,
  register as apiRegister,
  verifyEmailCode as apiVerifyEmailCode,
  type AuthStepResult,
} from './auth/credentials';
import { profileApi } from './auth/session';
import { signInWithPasskey } from './passkeys';
import { recordedFailure } from './reportError';
import { notifyWebSessionChanged } from './localFirst/webInferenceMode';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface AuthContextValue {
  user: AuthUser | null;
  tenant: Tenant | null;
  webToken: string | null;
  tenantToken: string | null;
  isAuthenticated: boolean;
  hasTenant: boolean;
  /**
   * Has the stored session been read off the device yet?
   *
   * `false` for the SERVER render and the first hydrated frame — localStorage
   * does not exist on the server, so `isAuthenticated` is unavoidably `false`
   * there for everyone, signed in or not. Anything that ACTS on being signed
   * out (a redirect to /login, opening a guest board instead of a server one)
   * must wait for this, or it fires against a signed-in user. Use the
   * `useRequireSession` hook rather than re-deriving that rule per page.
   */
  authReady: boolean;
  /** Resolves to `{ needsVerification: true, email }` when the account's email must
   *  be verified first — the caller flips to the code-entry step. Otherwise the
   *  session is set and it resolves to `{ needsVerification: false, ... }`. */
  login: (email: string, password: string) => Promise<AuthStepResult>;
  /** Sign in with a registered passkey. Sets the session in place. Pass an email to
   *  narrow to that account's credentials; omit it for the usernameless flow, where
   *  the browser offers whatever discoverable credential it holds for this site. */
  loginWithPasskey: (email?: string) => Promise<void>;
  register: (email: string, password: string, name: string | undefined, agreeToTerms: boolean, accountType?: 'standard' | 'freelancer' | 'sales', referralCode?: string, ageAttested?: boolean) => Promise<AuthStepResult>;
  /** Exchange the emailed OTP for a session (sets the session in place). `trustDevice`
   *  keeps the user signed in on this device for 30 days. */
  verifyEmail: (email: string, code: string, trustDevice: boolean) => Promise<void>;
  /** One-time account-type choice (Build vs Hired) for an OAuth/magic-link account
   *  that hasn't picked a role yet. Updates the stored user in place. */
  selectAccountType: (accountType: 'standard' | 'freelancer' | 'sales', ageAttested: boolean) => Promise<void>;
  /** Opt IN/OUT of being hired talent (independent of account type — the builder
   *  shell is unaffected). Updates the stored user in place. */
  setAvailableForHire: (available: boolean) => Promise<void>;
  /** Set a password on an OAuth-only account; the stored user then reads `hasPassword: true`. */
  setPassword: (password: string) => Promise<void>;
  selectTenant: (tenant: Tenant) => Promise<void>;
  /**
   * Take a session that was issued somewhere other than a sign-in form, and select the
   * workspace it belongs to — today, claiming a canvas invite link as a guest, where
   * the API mints the identity and the session in one call.
   *
   * It cannot be `adoptSession` followed by `selectTenant`: `selectTenant` reads the web
   * token out of STATE, and the state write from `adoptSession` has not landed in the
   * same tick. So the token it was handed is what it uses.
   */
  adoptIssuedSession: (token: string, user: AuthUser, tenantId: number) => Promise<void>;
  fetchTenants: () => Promise<Tenant[]>;
  logout: () => void;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [webToken, setWebToken] = useState<string | null>(null);
  const [tenantToken, setTenantToken] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  // Rehydrate from localStorage on mount, and again whenever ANOTHER window changes
  // the session: a sign-in pop-up (the Studio app) or a sign-out in another tab.
  // The `storage` event never fires in the window that wrote, so this cannot loop.
  useEffect(() => {
    const rehydrate = () => {
      setWebToken(getStoredWebToken());
      setTenantToken(getStoredTenantToken());
      setUser(getStoredUser());
      setTenant(getStoredTenant());
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    rehydrate();
    setInitialized(true);
    const onStorage = (event: StorageEvent) => {
      if (isSessionStorageKey(event.key)) rehydrate();
    };
    window.addEventListener('storage', onStorage);
    // A background renewal in THIS tab replaced the stored tokens (the `storage` event
    // is for other windows only); state must follow or it keeps sending a revoked token.
    window.addEventListener(SESSION_RENEWED_EVENT, rehydrate);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(SESSION_RENEWED_EVENT, rehydrate);
    };
  }, []);

  // Keep the short-lived web token renewed while signed in. Re-armed whenever the stored
  // token changes (sign-in, a renewal here, a renewal in another tab).
  useEffect(() => {
    if (!initialized || !webToken) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    void import('./auth/tokenRenewal').then(({ startTokenRenewal }) => {
      if (!disposed) stop = startTokenRenewal();
    }).catch(recordedFailure('Starting session renewal', undefined));
    return () => {
      disposed = true;
      stop?.();
    };
  }, [initialized, webToken]);

  // The voice-embedding cache registers its per-user wipe on sign-out when it loads. Loaded
  // once at mount (lazily, so the voice stack stays out of the root closure) so a sign-out
  // anywhere in this tab clears the persisted biometric cache even if no voice screen opened.
  useEffect(() => {
    void import('./voiceEmbeddingStore').catch(recordedFailure('Loading the voice cache for its sign-out wipe', undefined));
  }, []);

  // The platform policy's inference mode defaults on whether a session is present
  // (signed in = Hybrid, signed out = Local only) — THE web definition, `webSignedIn`,
  // read from storage. A session change in this tab re-applies it (other tabs follow
  // the storage event). The policy itself stays out of the root closure: it binds to this when it boots.
  const sessionPresent = !!(webToken || tenantToken);
  useEffect(() => {
    if (!initialized) return;
    notifyWebSessionChanged();
  }, [initialized, sessionPresent]);

  /**
   * Take a freshly-issued session. Three statements that must always happen
   * together — set the token, set the user, write both through to storage — and
   * that were previously spelled out at every place a session begins. A rehydrate
   * that reads a token with no matching user is a signed-in shell with nobody in
   * it, so they cannot be allowed to drift apart.
   */
  const adoptSession = useCallback((token: string, nextUser: AuthUser) => {
    setWebToken(token);
    setUser(nextUser);
    persistSession(token, nextUser);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthStepResult> => {
    const res = await apiLogin(email, password);
    if (!res.needsVerification) adoptSession(res.token, res.user);
    return res;
  }, [adoptSession]);

  const register = useCallback(
    async (email: string, password: string, name: string | undefined, agreeToTerms: boolean, accountType?: 'standard' | 'freelancer' | 'sales', referralCode?: string, ageAttested?: boolean): Promise<AuthStepResult> => {
      const res = await apiRegister(email, password, name, agreeToTerms, accountType, referralCode, ageAttested);
      // Registration returns no session — the email must be verified first — but keep
      // the session-setting branch for forward-compat if that ever changes.
      if (!res.needsVerification) adoptSession(res.token, res.user);
      return res;
    },
    [adoptSession]
  );

  const verifyEmail = useCallback(
    async (email: string, code: string, trustDevice: boolean) => {
      const res = await apiVerifyEmailCode(email, code, trustDevice);
      adoptSession(res.token, res.user);
    },
    [adoptSession]
  );

  /**
   * Sign in with a passkey. Separate from `login` rather than an overload of it
   * because the two prove different things: `login` takes a secret the user typed
   * and may still owe a second factor, this one takes an assertion the server has
   * already verified against its own origin. The session it yields is final.
   */
  const loginWithPasskey = useCallback(
    async (email?: string) => {
      const res = await signInWithPasskey(email);
      adoptSession(res.token, res.user as unknown as AuthUser);
    },
    [adoptSession]
  );

  const selectAccountType = useCallback(
    async (accountType: 'standard' | 'freelancer' | 'sales', ageAttested: boolean) => {
      if (!webToken) throw new Error('Not authenticated');
      const updated = await profileApi.selectAccountType(accountType, ageAttested);
      setUser(updated);
      persistSession(webToken, updated);
    },
    [webToken],
  );

  const setAvailableForHire = useCallback(
    async (available: boolean) => {
      if (!webToken) throw new Error('Not authenticated');
      const next = await profileApi.setAvailableForHire(available);
      setUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, availableForHire: next };
        persistSession(webToken, updated);
        return updated;
      });
    },
    [webToken],
  );

  const setPassword = useCallback(
    async (password: string) => {
      if (!webToken) throw new Error('Not authenticated');
      await profileApi.addPassword(password);
      setUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, hasPassword: true };
        persistSession(webToken, updated);
        return updated;
      });
    },
    [webToken],
  );

  const fetchTenants = useCallback(async (): Promise<Tenant[]> => {
    if (!webToken) throw new Error('Not authenticated');
    return getMyTenants(webToken);
  }, [webToken]);

  const selectTenant = useCallback(
    async (selected: Tenant) => {
      if (!webToken) throw new Error('Not authenticated');
      const res = await getTenantToken(webToken, selected.id);
      setTenantToken(res.token);
      setTenant(selected);
      persistTenantSession(res.token, selected);
    },
    [webToken]
  );

  const adoptIssuedSession = useCallback(
    async (token: string, nextUser: AuthUser, tenantId: number) => {
      adoptSession(token, nextUser);
      const tenants = await getMyTenants(token);
      const target = tenants.find((candidate) => Number(candidate.id) === tenantId);
      if (!target) throw new Error('Workspace unavailable');
      const res = await getTenantToken(token, target.id);
      setTenantToken(res.token);
      setTenant(target);
      persistTenantSession(res.token, target);
    },
    [adoptSession],
  );

  // Words the Brain journaled on this device (a message not yet saved) belong to the signed-in person in this workspace:
  // named here as the identity changes, and gone with the session.
  useEffect(() => {
    setPendingWordsOwner(user && tenant ? { tenant: tenant.id, user: user.id } : null);
  }, [user, tenant]);

  const logout = useCallback(() => {
    clearPendingWords();
    clearSession();
    setWebToken(null);
    setTenantToken(null);
    setUser(null);
    setTenant(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      tenant,
      webToken,
      tenantToken,
      isAuthenticated: !!webToken,
      hasTenant: !!tenantToken,
      authReady: initialized,
      login,
      loginWithPasskey,
      register,
      verifyEmail,
      selectAccountType,
      setAvailableForHire,
      setPassword,
      selectTenant,
      adoptIssuedSession,
      fetchTenants,
      logout,
    }),
    [
      user,
      tenant,
      webToken,
      tenantToken,
      initialized,
      login,
      loginWithPasskey,
      register,
      verifyEmail,
      selectAccountType,
      setAvailableForHire,
      setPassword,
      selectTenant,
      adoptIssuedSession,
      fetchTenants,
      logout,
    ]
  );

  // NEVER gate the tree on rehydration. Returning null until the localStorage
  // read completed made the SERVER render of every route — the marketing home
  // page included — an empty document: the only text in the delivered HTML was
  // the skip link. Crawlers, link unfurlers and Google's OAuth branding review
  // therefore saw a blank page with no product name and no description, which
  // reads as "the home page is behind a login". Children render immediately and
  // consumers that must not act on a not-yet-known session gate on `authReady`.
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

/**
 * Non-throwing variant: returns null when there is no AuthProvider above. For
 * shared components (e.g. RoleGate) that may render outside the provider (tests,
 * isolated previews) and must degrade gracefully instead of crashing the tree.
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
