import { describe, expect, it } from 'vitest';
import { isOpenRun, latestRun, objectBeingTouched, objectsOfStep } from './runSteps';
import { agentRun, OBJECT_ID, runStep } from './sessionAgentTestkit';

const OTHER = '22222222-2222-4222-8222-222222222222';

describe('objectsOfStep', () => {
  it('is what the step changed', () => {
    expect(objectsOfStep(runStep({ objectIds: [OTHER], detail: `{"objectId":"${OBJECT_ID}"}` }))).toEqual([OTHER]);
  });

  it('is the object a read named, even when its arguments were cut off or span lines', () => {
    expect(objectsOfStep(runStep({ detail: `{"objectId":"${OBJECT_ID}","fields":{"title":"cut o` }))).toEqual([OBJECT_ID]);
    expect(objectsOfStep(runStep({ detail: `{\n"note":"a\nb",\n"objectId":"${OBJECT_ID}"}` }))).toEqual([OBJECT_ID]);
  });

  it('reads no object out of what the agent said', () => {
    expect(objectsOfStep(runStep({ type: 'note', detail: `{"objectId":"${OBJECT_ID}"}` }))).toEqual([]);
    expect(objectsOfStep(runStep({ detail: null }))).toEqual([]);
  });
});

it('the object being touched is the newest step\'s that has one', () => {
  expect(objectBeingTouched([runStep({ objectIds: [OBJECT_ID] }), runStep({ objectIds: [OTHER] }), runStep({ type: 'note' })])).toBe(OTHER);
  expect(objectBeingTouched([])).toBeNull();
});

it('a run that went silent is still open', () => {
  expect(isOpenRun({ status: 'unresponsive' })).toBe(true);
  expect(isOpenRun({ status: 'cancelled' })).toBe(false);
});

it('the latest run is the agent\'s own newest', () => {
  const runs = [agentRun({ id: 3 }), agentRun({ id: 9, agentRef: 'other' }), agentRun({ id: 5 })];
  expect(latestRun(runs, 'manifest:content')?.id).toBe(5);
  expect(latestRun(runs, 'nobody')).toBeNull();
});
