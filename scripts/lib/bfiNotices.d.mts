export const NOTICES: string;
export const BFI_NOTICES: string[];
/** `THIRD_PARTY_NOTICES`, or one `THIRD_PARTY_NOTICES.<platform>-<arch>` per binary. */
export function vendoredNotices(dir: string): string[];
export function copyBfiNotices(options: {
  /** The vendored package directory (`packages/bfi-web` or `packages/bfi-node`). */
  from: string;
  /** The output directory (created when missing). */
  to: string;
  /** The one `<platform>-<arch>` that ships; default the notices of every binary. */
  target?: string;
}): void;
