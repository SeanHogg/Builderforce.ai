import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { parseAccountBrainPreferences, setAccountBrainPreferences } from './accountBrainPreferences';
import type { Db } from '../../infrastructure/database/connection';
import type { UserId } from '../../domain/shared/types';

describe('regression: account Brain preferences carry the PRD 51 D1 "Show execution steps" choice', () => {
  it('is ON by default: nothing is stored until the person turns it off', () => {
    expect(parseAccountBrainPreferences({})).not.toHaveProperty('showExecutionSteps');
    expect(parseAccountBrainPreferences({ showExecutionSteps: true })).not.toHaveProperty('showExecutionSteps');
  });

  it('keeps an explicit OFF and ignores anything that is not a boolean', () => {
    expect(parseAccountBrainPreferences({ showExecutionSteps: false }).showExecutionSteps).toBe(false);
    expect(parseAccountBrainPreferences({ showExecutionSteps: 'false' })).not.toHaveProperty('showExecutionSteps');
  });

  it('a partial save of only the steps choice leaves every other stored field, and turning it back ON clears the OFF', async () => {
    const off = fakeDb([[{ value: { effort: 'thorough', failoverModels: ['or/b'] } }], []]);
    const saved = await setAccountBrainPreferences(undefined, off as unknown as Db, 7, 'user-steps-1' as UserId, { showExecutionSteps: false });
    expect(saved).toMatchObject({ effort: 'thorough', failoverModels: ['or/b'], showExecutionSteps: false });
    const on = fakeDb([[{ value: { effort: 'thorough', showExecutionSteps: false } }], []]);
    const back = await setAccountBrainPreferences(undefined, on as unknown as Db, 7, 'user-steps-2' as UserId, { showExecutionSteps: true });
    expect(back.effort).toBe('thorough');
    expect(back).not.toHaveProperty('showExecutionSteps');
  });
});
