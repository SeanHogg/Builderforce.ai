/**
 * Nothing runs on a clock (docs/specs/zero-cost-platform.md §0): the Worker has no scheduled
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
    expect(toml).not.toMatch(/^\s*cron[s]\s*=/m);
  });

  it('regression: the cron gate and its registry are gone', () => {
    const source = read('./index.ts');
    expect(source).not.toMatch(/cronSweeps|cronSweepRunner|cronWorkSignal/);
  });

  // The one clock allowed (operator decision 2026-12-09): a PAID session's own Durable Object
  // alarm. Still no `scheduled()` handler and no `[triggers]` — the checks above stand.
  it('regression: schedules run only on per-session DO alarms', () => {
    const toml = read('../wrangler.toml');
    expect(toml).toMatch(/class_name\s*=\s*"SessionScheduleDO"/);
    const doSource = read('./infrastructure/relay/SessionScheduleDO.ts');
    expect(doSource).toMatch(/\basync\s+alarm\s*\(/);
  });
});
