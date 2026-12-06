/**
 * Nothing runs on a clock (docs/specs/zero-cost-platform.md §0): the Worker has no `scheduled()`
 * handler and wrangler declares no cron triggers. Work is an Operation, run by an event, a read or
 * an operator. These read the SOURCE, because the Workers runtime would silently accept either.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (rel: string): string => readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');

describe('regression: no scheduler', () => {
  it('regression: index.ts exports no scheduled handler', () => {
    const source = read('./index.ts');
    expect(source).not.toMatch(/\basync\s+scheduled\s*\(/);
    expect(source).not.toMatch(/\bscheduled\s*:\s*(async\s*)?(\(|function)/);
    expect(source).not.toMatch(/ScheduledController/);
  });

  it('regression: wrangler.toml has no [triggers]', () => {
    const toml = read('../wrangler.toml');
    expect(toml).not.toMatch(/^\s*\[triggers\]/m);
    expect(toml).not.toMatch(/^\s*crons\s*=/m);
  });

  it('regression: the cron gate and its registry are gone', () => {
    const source = read('./index.ts');
    expect(source).not.toMatch(/cronSweeps|cronSweepRunner|cronWorkSignal/);
  });
});
