import { describe, expect, it } from 'vitest';
import { changedAfter, changedObjects, isOpenRun, latestRun, objectBeingTouched, objectsOfStep } from './runSteps';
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

it('regression: what a run changed is each object it wrote to, once; a read or a note changes nothing', () => {
  expect(changedObjects([
    runStep({ objectIds: [OTHER], wrote: true }), runStep({ objectIds: [OBJECT_ID], wrote: false }),
    runStep({ objectIds: [OTHER], wrote: true }), runStep({ type: 'note', objectIds: [OBJECT_ID], wrote: true }),
  ])).toEqual([OTHER]);
});

it('regression: a change allowed after the check is one the check did not see; a read after it is not', () => {
  const at = '2026-01-01T00:03:00.000Z';
  const later = '2026-01-01T00:04:00.000Z';
  expect(changedAfter([runStep({ at: later, wrote: true })], at)).toBe(true);
  expect(changedAfter([runStep({ wrote: true }), runStep({ at: later, wrote: false }), runStep({ at: later, type: 'check' })], at)).toBe(false);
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
