export interface LedgerTrack {
  name: string;
  env: string;
  dir: string;
  sibling: boolean;
  [key: string]: unknown;
}
export function tracksBuiltByBootstrap<T extends LedgerTrack>(
  tracks: readonly T[],
  env: Record<string, string | undefined>,
): T[];
export function assertNoLedgerNameCollisions(
  trackFiles: readonly { track: { dir: string }; files: readonly string[] }[],
): void;
