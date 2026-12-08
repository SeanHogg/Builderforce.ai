import { beforeEach, describe, expect, it } from 'vitest';
import { __clearL1CacheForTests } from '../../../infrastructure/cache/readThroughCache';
import * as barrel from '../projectEvermind';
import { projectEvermindBase, projectEvermindRef, versionKey, PROJECT_EVERMIND_ROOT } from './head';
import { isLiveLearnTarget } from './grouping';
import { coordinatorName, coordinatorStub } from './coordinator';
import { setProjectEvermindMode, setProjectEvermindTeacher, setProjectEvermindInference } from './inference';
import type { Env } from '../../../env';

beforeEach(() => __clearL1CacheForTests());

/** db mock recording every `.update().set(payload)`. */
function recordingDb() {
  const setCalls: Array<Record<string, unknown>> = [];
  const db = {
    update: () => {
      const chain = {
        set: (values: Record<string, unknown>) => { setCalls.push(values); return chain; },
        where: async () => [],
      };
      return chain;
    },
  } as never;
  return { db, setCalls };
}

describe('projectEvermind module split', () => {
  it('regression: the barrel still exposes every public export of the pre-split module', () => {
    const names = [
      'PROJECT_EVERMIND_ROOT', 'projectEvermindBase', 'projectEvermindRef', 'invalidateProjectEvermindHead',
      'getProjectEvermindHead', 'invalidateEvermindGrouping', 'resolveEffectiveEvermindProjectId',
      'resolveEvermindTargets', 'isLiveLearnTarget', 'contributeTextToProjectEverminds', 'putProjectEvermindVersion',
      'seedProjectEvermind', 'reseedProjectEvermind', 'generateDefaultEvermindBase', 'ensureProjectEvermindSeeded',
      'provisionDefaultProjectEvermind', 'recordProjectEvermindMerge', 'PROJECT_EVERMIND_MODEL_PREFIX',
      'resolveProjectEvermindModelPin', 'resolveProjectInferenceModel', 'QUARANTINE_FAILURE_STREAK',
      'setProjectEvermindInference', 'recordEvermindServeOutcome', 'quarantineProjectEvermind',
      'setProjectEvermindTeacher', 'coordinatorName', 'coordinatorStub', 'dispatchProjectEvermindLearnText',
      'getProjectEvermindActivity', 'getProjectEvermindContributionStatus', 'listProjectEvermindMemories',
      'computeProjectAffect', 'getProjectEvermindContributions', 'validateProjectEvermindRecall',
      'recallProjectEvermindMemory', 'buildEvermindLessonsBlock', 'flushProjectEvermind',
      'reindexProjectEvermindRecall', 'discardProjectEvermindPending', 'forgetProjectEvermindMemories',
      'MEMORY_EXTRACT_MAX_ENTRIES', 'extractMemoriesToEvermind', 'setProjectEvermindMode',
    ];
    for (const n of names) expect((barrel as Record<string, unknown>)[n], n).toBeDefined();
  });

  it('builds the immutable R2 layout and cache key', () => {
    expect(projectEvermindBase(1, 2)).toBe(`${PROJECT_EVERMIND_ROOT}/1/2`);
    expect(projectEvermindRef(1, 2, 7)).toBe('evermind/project/1/2/v7');
    expect(versionKey(1, 2)).toBe('project_evermind:1:2');
  });

  it('isLiveLearnTarget requires seeded AND connected', () => {
    const base = { tenantId: 1, projectId: 1, name: 'n', contributions: 0, inferenceEnabled: false, teacherModel: null, lastLearnedAt: null, ref: null, quarantinedAt: null, quarantineReason: null } as const;
    expect(isLiveLearnTarget({ ...base, version: 1, mode: 'connected' })).toBe(true);
    expect(isLiveLearnTarget({ ...base, version: 0, mode: 'connected' })).toBe(false);
    expect(isLiveLearnTarget({ ...base, version: 3, mode: 'offline-frozen' })).toBe(false);
  });

  it('coordinatorStub is null without the binding and named per project when present', () => {
    expect(coordinatorStub({} as Env, 1, 2)).toBeNull();
    expect(coordinatorName(1, 2)).toBe('proj:1:2');
  });

  it('regression: setters share one head-row patch (mode / teacher / inference write the same shape as before)', async () => {
    const env = {} as Env;
    const { db, setCalls } = recordingDb();
    await setProjectEvermindMode(env, db, 1, 2, 'offline-frozen');
    await setProjectEvermindTeacher(env, db, 1, 2, '  gpt-x ');
    await setProjectEvermindTeacher(env, db, 1, 2, '   ');
    await setProjectEvermindInference(env, db, 1, 2, true);
    expect(setCalls).toHaveLength(4);
    expect(setCalls[0]).toMatchObject({ mode: 'offline-frozen', updatedAt: expect.any(Date) });
    expect(setCalls[1]).toMatchObject({ teacherModel: 'gpt-x', updatedAt: expect.any(Date) });
    expect(setCalls[2]).toMatchObject({ teacherModel: null });
    expect(setCalls[3]).toMatchObject({
      inferenceEnabled: true, serveFailureStreak: 0, quarantinedAt: null, quarantineReason: null, updatedAt: expect.any(Date),
    });
  });
});
