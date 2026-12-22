/**
 * Whether a command line is a package install — the ONE test the workspace shell (which installs from snapshots) and
 * the run session (which marks a manifest's one-off install step, so its failure reads as an install failure) share.
 * A dependency-free leaf, so a caller does not load the shell to ask.
 */

/** `npm install`, `pnpm add zod`, `yarn ci`… — a line that STARTS with a package install (`npm ci;` counts too). */
const INSTALL_COMMAND = /^\s*(?:npm|pnpm|yarn)\s+(?:install|i|ci|add)(?=[\s;&|]|$)/;

/** Shell operators that chain or pipe a second command onto the line. */
const CHAINED = /&&|\|\||[;|]/;

export function isInstallCommand(command: string): boolean {
  return INSTALL_COMMAND.test(command);
}

/**
 * The WHOLE line is a package install — nothing chained after it (`npm install && npm run dev` is a dev server that
 * installs first, and its failure is not an install failure). What marks a service as the run's install step.
 */
export function isInstallOnlyCommand(command: string): boolean {
  return isInstallCommand(command) && !CHAINED.test(command);
}
