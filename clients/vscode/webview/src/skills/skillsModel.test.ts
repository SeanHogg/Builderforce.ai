import { describe, expect, it } from 'vitest';
import type { ReviewView, SkillCardView } from '../../../src/experience/skillsViewProtocol';
import {
  cap, fmt, isRemembered, reviewDraft, reviewEdits, routineOf, runRequest, scheduleDraft, scheduleText, stepText, valKey, withoutSecrets,
} from './skillsModel';

const skill: SkillCardView = {
  id: 's1', name: 'Invoice', program: 'app.exe', stepCount: 3, routine: null,
  params: [
    { name: 'customer', label: 'Customer', secret: false, default: 'ACME', kept: false },
    { name: 'pin', label: 'PIN', secret: true, default: null, kept: true },
  ],
};

describe('fmt / cap / scheduleText', () => {
  it('fills placeholders in order and falls back to the key', () => {
    expect(fmt({ a: 'Step {0} of {1}' }, 'a', 2, 5)).toBe('Step 2 of 5');
    expect(fmt({}, 'missing')).toBe('missing');
    expect(cap('failed')).toBe('Failed');
    expect(cap('')).toBe('');
  });

  it('words both schedule kinds, zero-padding the time', () => {
    const L = { routineEvery: 'Every {0} minutes', routineDaily: 'Daily at {0}' };
    expect(scheduleText(L, { every: 'minutes', minutes: 15 })).toBe('Every 15 minutes');
    expect(scheduleText(L, { every: 'day', hour: 9, minute: 5 })).toBe('Daily at 09:05');
  });
});

describe('run form', () => {
  it('sends defaults for plain params and remembers a kept secret unless unticked', () => {
    const draft = { vals: { [valKey('s1', 'pin')]: '1234' }, remember: {} };
    expect(runRequest(draft, skill)).toEqual({ skillId: 's1', values: { customer: 'ACME', pin: '1234' }, remember: ['pin'] });
    const unticked = { ...draft, remember: { [valKey('s1', 'pin')]: false } };
    expect(isRemembered(unticked, 's1', skill.params[1]!)).toBe(false);
    expect(runRequest(unticked, skill).remember).toEqual([]);
  });

  it('drops typed secrets from the draft once a run starts but keeps plain values', () => {
    const draft = { vals: { [valKey('s1', 'pin')]: '1234', [valKey('s1', 'customer')]: 'Bob' }, remember: {} };
    expect(withoutSecrets(draft, skill).vals).toEqual({ [valKey('s1', 'customer')]: 'Bob' });
  });
});

describe('schedule form', () => {
  it('starts from the saved routine, else every 15 minutes enabled', () => {
    expect(scheduleDraft(skill)).toMatchObject({ kind: 'minutes', minutes: 15, time: '09:00', enabled: true });
    const daily = { ...skill, routine: { schedule: { every: 'day', hour: 7, minute: 30 } as const, values: { customer: 'Z' }, enabled: false } };
    expect(scheduleDraft(daily)).toMatchObject({ kind: 'day', time: '07:30', enabled: false, values: { customer: 'Z' } });
  });

  it('never schedules a secret and clamps minutes to at least 1', () => {
    const draft = { ...scheduleDraft(skill), minutes: 0, values: { pin: 'x' } };
    expect(routineOf(draft, skill)).toEqual({ schedule: { every: 'minutes', minutes: 1 }, values: { customer: 'ACME' }, enabled: true });
    expect(routineOf({ ...draft, kind: 'day', time: '18:45' }, skill).schedule).toEqual({ every: 'day', hour: 18, minute: 45 });
  });
});

describe('review', () => {
  const review: ReviewView = {
    episodeId: 'e1', name: 'Rec', program: 'app.exe',
    steps: [
      { id: 'a', kind: 'click', target: 'Send', isValue: false, secret: false, paramName: '', requiresApproval: true },
      { id: 'b', kind: 'setValue', target: 'Name', isValue: true, secret: false, paramName: 'name', requiresApproval: false },
      { id: 'c', kind: 'keys', target: 'Ctrl+S', isValue: false, secret: false, paramName: '', requiresApproval: false },
    ],
  };

  it('sends no edits for an untouched review', () => {
    expect(reviewEdits(reviewDraft(review), review)).toEqual({ name: 'Rec', removed: [], fixed: [], approvals: {}, paramNames: {} });
  });

  it('reports removals, pins, changed gates and renamed params; a removed step carries nothing else', () => {
    const draft = reviewDraft(review);
    draft.removed.a = true;
    draft.approvals.a = false;
    draft.fixed.b = true;
    draft.paramNames.b = 'who';
    draft.approvals.c = true;
    expect(reviewEdits(draft, review)).toEqual({ name: 'Rec', removed: ['a'], fixed: ['b'], approvals: { c: true }, paramNames: { b: 'who' } });
  });

  it('words each step kind', () => {
    const L = { stepClick: 'Click {0}', stepType: 'Type in {0}', stepKeys: 'Keys {0}' };
    expect(review.steps.map((s) => stepText(L, s))).toEqual(['Click Send', 'Type in Name', 'Keys Ctrl+S']);
  });
});
