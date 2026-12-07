import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEPLOY_RUNS_POLL_MS } from './DeployRunsPanel';

/**
 * The deploy-runs poll is the one polling primitive at the slow cadence (docs/specs/zero-cost-platform.md
 * section 7.2 item 11), not a hand-rolled five-second interval.
 */
describe('regression: DeployRunsPanel polls through usePolledResource', () => {
  const source = readFileSync(resolve(__dirname, 'DeployRunsPanel.tsx'), 'utf8');

  it('polls at 60 seconds', () => {
    expect(DEPLOY_RUNS_POLL_MS).toBe(60_000);
  });

  it('uses the shared primitive and owns no timer', () => {
    expect(source).toMatch(/usePolledResource\(load,\s*\{[^}]*intervalMs:\s*DEPLOY_RUNS_POLL_MS/);
    expect(source).not.toMatch(/setInterval\(/);
  });
});
