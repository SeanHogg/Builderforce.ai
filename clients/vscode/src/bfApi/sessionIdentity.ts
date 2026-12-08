/**
 * Who the editor is acting as right now (tenant + user), as ONE string a per-identity cache keys on.
 * Kept free of the VS Code API so a cache module can use it without importing the session: `session.ts`
 * registers the real provider when it loads. Before one is registered the key is the empty string.
 */
let provider: () => string = () => "";

/** Registered once by `session.ts`. */
export function setSessionIdentityProvider(next: () => string): void {
  provider = next;
}

/** The identity key now: changes on a workspace switch and on a sign-out / sign-in as someone else. */
export function sessionIdentityKey(): string {
  return provider();
}
