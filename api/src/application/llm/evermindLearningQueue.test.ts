/**
 * The review queue's replay read (MEM-08): a producer finds the candidate already queued
 * under a key ONLY inside its own tenant and project.
 */
import { describe, expect, it } from 'vitest';
import { capturingDb, filtersTenant } from '../../test/capturedWhere';
import { findLearningCandidateByKey } from './evermindLearningQueue';

describe('findLearningCandidateByKey', () => {
  it('reads the candidate tenant- and project-scoped by its fact key', async () => {
    const { db, wheres } = capturingDb([{ id: 4, status: 'pending' }]);
    const found = await findLearningCandidateByKey(db, 3, 42, 'incident-learning:abc');
    expect(found).toEqual({ id: 4, status: 'pending' });
    expect(wheres).toHaveLength(1);
    expect(filtersTenant(wheres[0]!, 'evermind_learning_candidates', 3)).toBe(true);
    expect(wheres[0]!.sql).toContain('"evermind_learning_candidates"."project_id" =');
    expect(wheres[0]!.params).toEqual(expect.arrayContaining([42, 'incident-learning:abc']));
  });

  it('answers null when nothing is queued under the key', async () => {
    const { db } = capturingDb([]);
    expect(await findLearningCandidateByKey(db, 3, 42, 'incident-learning:none')).toBeNull();
  });
});
