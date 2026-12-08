/**
 * Shared shape of every mutating action on the Security panel (set up / enable /
 * disable MFA, regenerate codes, revoke a session or token): clear the banner,
 * run the call, refresh on success, surface the error text on failure.
 */

export interface SecurityActionDeps {
  /** Writes the panel's status banner (an empty string clears it). */
  setMessage: (message: string) => void;
  /** Turns a thrown value into localized banner text. */
  errorText: (e: unknown) => string;
  /** Re-selects the current user so the details view refreshes. */
  onDone: () => void;
}

/** A mutation runner bound to the selected workspace + user. */
export type SecurityRun = (action: () => Promise<unknown>) => Promise<void>;

export async function runSecurityAction(deps: SecurityActionDeps, action: () => Promise<unknown>): Promise<void> {
  deps.setMessage('');
  try {
    await action();
    deps.onDone();
  } catch (e) {
    deps.setMessage(deps.errorText(e));
  }
}

/** The selected workspace + user an action targets. */
export interface SecurityTarget {
  tenantId: number;
  userId: string;
}

/** TOTP entry is digits only, capped at six. */
export function sanitizeTotp(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6);
}
