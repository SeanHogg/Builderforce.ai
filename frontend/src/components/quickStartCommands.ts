/**
 * The literal shell commands the QuickStart panel shows and copies. They are code,
 * not copy: they stay identical in every locale, so they live here rather than in
 * the message catalogs.
 *
 * The repo is ONE pnpm workspace with ONE root lockfile, so the from-source path
 * clones into `Builderforce.ai`, installs at the root filtered to agent-runtime and
 * its workspace dependencies, then builds agent-runtime with `pnpm --dir`.
 */
export const HACKABLE_CLONE_COMMAND = 'git clone https://github.com/SeanHogg/Builderforce.ai.git';
export const HACKABLE_INSTALL_COMMAND = 'cd Builderforce.ai && pnpm install --filter "{./agent-runtime/**}..."';
export const HACKABLE_BUILD_COMMAND = 'pnpm --dir agent-runtime ui:build && pnpm --dir agent-runtime build';
export const HACKABLE_ONBOARD_COMMAND = 'node agent-runtime/builderforce.mjs onboard';

export const HACKABLE_INSTALLER_COMMAND = 'curl -fsSL https://builderforce.ai/install.sh | bash -s -- --install-method git';
export const ONBOARD_COMMAND = 'builderforce onboard';
