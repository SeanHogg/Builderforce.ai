import { describe, expect, it } from 'vitest';
import {
  findOperation,
  OPERATION_GROUPS,
  OPERATIONS,
  validateOperationRegistry,
  type OperationDef,
} from './operationRegistry';
import { NOTHING_TO_REPORT } from './operationResult';
import { OPERATION_KEYS } from '@builderforce/operations-contract';

const def = (over: Partial<OperationDef> & Pick<OperationDef, 'key'>): OperationDef => ({
  group: 'maintenance', mode: 'manual', description: 'x', run: async () => NOTHING_TO_REPORT, ...over,
});

describe('the real registry vs the shared key list', () => {
  it('regression: OPERATION_KEYS (which the page labels from the catalog) lists exactly the registered operations', () => {
    expect([...OPERATION_KEYS].sort()).toEqual(OPERATIONS.map((op) => op.key).sort());
  });
});

describe('the real registry', () => {
  it('is a valid registry', () => {
    expect(validateOperationRegistry(OPERATIONS)).toEqual([]);
  });

  it('gives every operation a mode, a description and a known group', () => {
    for (const op of OPERATIONS) {
      expect(['event', 'lazy', 'manual'], op.key).toContain(op.mode);
      expect(op.description.length, op.key).toBeGreaterThan(0);
      expect(OPERATION_GROUPS, op.key).toContain(op.group);
    }
  });

  it('names a triggeredBy file for every event and lazy operation, and for no manual one', () => {
    for (const op of OPERATIONS) {
      if (op.mode === 'manual') expect(op.triggeredBy, op.key).toBeUndefined();
      else expect(op.triggeredBy, op.key).toMatch(/^api\/src\/.+\.ts$/);
    }
  });

  it('keeps every `after` inside its own group', () => {
    for (const op of OPERATIONS.filter((o) => o.after)) {
      expect(findOperation(op.after!)?.group, op.key).toBe(op.group);
    }
  });

  it('skips on a failed predecessor only for phone-number-rent', () => {
    expect(OPERATIONS.filter((o) => o.skipIfAfterFailed).map((o) => o.key)).toEqual(['phone-number-rent']);
  });

  it('declares exactly the operations that can start billable runs or Stripe writes as dispatching', () => {
    expect(OPERATIONS.filter((o) => o.dispatches).map((o) => o.key).sort()).toEqual([
      'agent-benchmark', 'auto-exec', 'deferred-dispatch', 'manager', 'mailbox-automation',
      'plan-price-migrate', 'pr-conduct', 'pr-merge', 'qa-sweep', 'security', 'specialist-evals', 'stripe-webhook-events', 'validator',
    ].sort());
  });

  it('chains the retention and insights operations in order', () => {
    expect(findOperation('db-vacuum')?.after).toBe('retention');
    expect(findOperation('db-pressure')?.after).toBe('db-vacuum');
    expect(findOperation('metric-rollups')?.after).toBe('object-registry');
    expect(findOperation('canvas-triggers')?.after).toBe('metric-rollups');
  });

  it('has no leftover cron cadence or gate vocabulary on a definition', () => {
    for (const op of OPERATIONS) expect(Object.keys(op), op.key).not.toContain('cadence');
  });
});

describe('validateOperationRegistry', () => {
  it('fails on a missing mode', () => {
    const errors = validateOperationRegistry([def({ key: 'a', mode: undefined as never })]);
    expect(errors.join('\n')).toMatch(/a: missing or unknown `mode`/);
  });

  it.each(['event', 'lazy'] as const)('fails on a %s operation without triggeredBy', (mode) => {
    expect(validateOperationRegistry([def({ key: 'a', mode })]).join('\n')).toMatch(/a: .* operation has no `triggeredBy`/);
    expect(validateOperationRegistry([def({ key: 'a', mode, triggeredBy: 'api/src/x.ts' })])).toEqual([]);
  });

  it('fails on a manual operation that declares triggeredBy', () => {
    expect(validateOperationRegistry([def({ key: 'a', triggeredBy: 'api/src/x.ts' })]).join('\n')).toMatch(/manual operation must not declare/);
  });

  it('fails on an `after` that crosses groups', () => {
    const errors = validateOperationRegistry([
      def({ key: 'a', group: 'maintenance' }),
      def({ key: 'b', group: 'insights', after: 'a' }),
    ]);
    expect(errors.join('\n')).toMatch(/b: `after` 'a' is in group maintenance, not insights/);
  });

  it('fails on an unknown, self-referencing or cyclic `after`', () => {
    expect(validateOperationRegistry([def({ key: 'a', after: 'zzz' })]).join('\n')).toMatch(/unknown operation 'zzz'/);
    expect(validateOperationRegistry([def({ key: 'a', after: 'a' })]).join('\n')).toMatch(/names itself/);
    expect(validateOperationRegistry([def({ key: 'a', after: 'b' }), def({ key: 'b', after: 'a' })]).join('\n')).toMatch(/cycle/);
  });

  it('fails on skipIfAfterFailed without an `after`, a duplicate key and an unsafe key', () => {
    expect(validateOperationRegistry([def({ key: 'a', skipIfAfterFailed: true })]).join('\n')).toMatch(/skipIfAfterFailed without/);
    expect(validateOperationRegistry([def({ key: 'a' }), def({ key: 'a' })]).join('\n')).toMatch(/duplicate key/);
    expect(validateOperationRegistry([def({ key: 'Bad Key' })]).join('\n')).toMatch(/route-safe/);
  });
});
