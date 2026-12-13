import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SESSION_CONTAINER_PREFIX } from './sessionContainerNames';

describe('SESSION_CONTAINER_PREFIX', () => {
  it('is the instance-name prefix containerMinutes reads the session from', () => {
    expect(SESSION_CONTAINER_PREFIX).toBe('session-schedule:');
  });

  it('regression: the hosts that build a stub name never import the DO class, which loads cloudflare:workers', () => {
    for (const host of ['sessionContainerRunHost.ts', 'sessionContainerWorkforceHost.ts']) {
      const source = readFileSync(join(__dirname, host), 'utf8');
      expect(source, host).not.toMatch(/from '\.\/SessionContainerDO'/);
      expect(source, host).toMatch(/from '\.\/sessionContainerNames'/);
    }
  });
});
