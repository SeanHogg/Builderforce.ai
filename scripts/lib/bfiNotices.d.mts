export const BFI_NOTICES: string[];
export function copyBfiNotices(options: {
  /** The vendored package directory (`packages/bfi-web` or `packages/bfi-node`). */
  from: string;
  /** The output directory (created when missing). */
  to: string;
}): void;
