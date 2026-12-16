import { describe, it, expect } from 'vitest';
import {
  HACKABLE_BUILD_COMMAND,
  HACKABLE_CLONE_COMMAND,
  HACKABLE_INSTALL_COMMAND,
  HACKABLE_ONBOARD_COMMAND,
} from './quickStartCommands';

/**
 * The repo is ONE root pnpm workspace with ONE lockfile. The from-source QuickStart
 * path used to `cd builderforce-agents/agent-runtime && pnpm install`, which no
 * longer installs anything useful: agent-runtime has no lockfile of its own.
 */
describe('QuickStart from-source commands', () => {
  it('regression: clones into the default Builderforce.ai checkout directory', () => {
    expect(HACKABLE_CLONE_COMMAND).toBe('git clone https://github.com/SeanHogg/Builderforce.ai.git');
    expect(HACKABLE_INSTALL_COMMAND.startsWith('cd Builderforce.ai && ')).toBe(true);
  });

  it('regression: installs at the workspace root, filtered to agent-runtime', () => {
    expect(HACKABLE_INSTALL_COMMAND).toContain('pnpm install --filter "{./agent-runtime/**}..."');
    expect(HACKABLE_INSTALL_COMMAND).not.toContain('cd Builderforce.ai/agent-runtime');
  });

  it('regression: builds agent-runtime from the root with --dir', () => {
    expect(HACKABLE_BUILD_COMMAND).toBe('pnpm --dir agent-runtime ui:build && pnpm --dir agent-runtime build');
    expect(HACKABLE_ONBOARD_COMMAND).toBe('node agent-runtime/builderforce.mjs onboard');
  });

  it('never mentions the retired builderforce-agents checkout directory', () => {
    for (const command of [HACKABLE_CLONE_COMMAND, HACKABLE_INSTALL_COMMAND, HACKABLE_BUILD_COMMAND, HACKABLE_ONBOARD_COMMAND]) {
      expect(command).not.toMatch(/builderforce-agents/);
    }
  });
});
