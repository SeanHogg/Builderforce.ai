export function copyBfiAddons(options: {
  /** The vendored package directory (`packages/bfi-node`). */
  from: string;
  /** The output directory (created when missing). */
  to: string;
  /** A `<platform>-<arch>` tag to keep; default every addon. */
  target?: string;
  /** Also copy `index.js` (the loader) beside the addons. */
  withFace?: boolean;
}): string[];
