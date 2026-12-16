/**
 * THE byte-count formatter for the web app is the shared one (`@builderforce/format-bytes`), at its default
 * rule: whole bytes, one decimal from KB on (`900 B`, `2.0 KB`, `12.4 KB`, `3.0 MB`). The agent runtime, its
 * control UI, the Brain and the knowledge view render a size the same way. Re-exported here because every
 * file surface imports `@/lib/formatBytes`, and `scripts/check-primitive-duplication.mjs` names this path as
 * the primitive's owner. Callers that want an EMPTY label for an unknown size (0 / non-finite) guard before
 * calling: a zero is a real size, not a missing one.
 */
export { formatBytes } from '@builderforce/format-bytes';
