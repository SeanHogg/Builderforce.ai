export function copyBfiAddons(options: {
  /** The vendored package directory (`packages/bfi-node`). */
  from: string;
  /** The output directory (created when missing). */
  to: string;
  /** A `<platform>-<arch>` tag to keep; default every addon. */
  target?: string;
  /** Also copy `index.js` (the loader) beside the addons. */
  withFace?: boolean;
  /** Shipped output: an addon `SOURCE.json` lists and the package lacks throws (`true`) or is warned about (`false`). */
  packaging?: boolean;
}): string[];

/** The addon files `SOURCE.json` lists for `target` (default: every platform) that are not there. */
export function missingBfiAddons(options: { from: string; target?: string }): string[];
