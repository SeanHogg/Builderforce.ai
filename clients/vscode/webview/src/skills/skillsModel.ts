/**
 * The Skills screen's pure logic: wording, and the host messages its forms build. Kept out of
 * the components so the rules (what a run sends, how a schedule is read back, what a review
 * edits) are tested without a DOM.
 */
import type { ReviewEdits, Schedule } from '@seanhogg/builderforce-memory-engine';
import type {
  ReviewStepView, ReviewView, RoutineInput, SkillCardView, SkillParamView,
} from '../../../src/experience/skillsViewProtocol';

/** The host's localized labels (`skillsLabels()`); the page has no strings of its own. */
export type SkillsLabels = Record<string, string>;

/** `{0}`, `{1}` … filled in order. An unknown key shows as itself, never blank. */
export function fmt(labels: SkillsLabels, key: string, ...args: Array<string | number>): string {
  let text = labels[key] ?? key;
  args.forEach((arg, i) => { text = text.split(`{${i}}`).join(String(arg)); });
  return text;
}

export function cap(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

const pad = (n: number): string => (n < 10 ? '0' : '') + n;

export function scheduleText(labels: SkillsLabels, schedule: Schedule): string {
  if (schedule.every === 'minutes') return fmt(labels, 'routineEvery', schedule.minutes);
  return fmt(labels, 'routineDaily', `${pad(schedule.hour)}:${pad(schedule.minute)}`);
}

// ---- Run form ----------------------------------------------------------------------------

export interface RunDraft {
  /** Typed values by `valKey`; absent = untouched (so the param's default shows). */
  vals: Record<string, string>;
  /** Remember-this-secret choices by `valKey`; absent = follow whether it is already kept. */
  remember: Record<string, boolean>;
}

export const valKey = (skillId: string, name: string): string => `${skillId}|${name}`;

/** A kept secret stays ticked until the person unticks it; unticking forgets it. */
export function isRemembered(draft: RunDraft, skillId: string, param: SkillParamView): boolean {
  const chosen = draft.remember[valKey(skillId, param.name)];
  return chosen !== undefined ? chosen : param.kept;
}

export function runValue(draft: RunDraft, skillId: string, param: SkillParamView): string {
  const typed = draft.vals[valKey(skillId, param.name)];
  return typed !== undefined ? typed : (param.secret ? '' : (param.default ?? ''));
}

/** The `run.start` body: only the filled values, and the secrets to keep in the keychain. */
export function runRequest(draft: RunDraft, skill: SkillCardView): { skillId: string; values: Record<string, string>; remember: string[] } {
  const values: Record<string, string> = {};
  const remember: string[] = [];
  for (const param of skill.params) {
    const value = runValue(draft, skill.id, param);
    if (value) values[param.name] = value;
    if (param.secret && isRemembered(draft, skill.id, param)) remember.push(param.name);
  }
  return { skillId: skill.id, values, remember };
}

/** The draft once a run has started: a typed secret never lingers in the page. */
export function withoutSecrets(draft: RunDraft, skill: SkillCardView): RunDraft {
  const vals = { ...draft.vals };
  for (const param of skill.params) if (param.secret) delete vals[valKey(skill.id, param.name)];
  return { ...draft, vals };
}

// ---- Schedule form -----------------------------------------------------------------------

export interface ScheduleDraft {
  kind: 'minutes' | 'day';
  minutes: number;
  time: string;
  enabled: boolean;
  values: Record<string, string>;
}

/** The form's start: the skill's routine as saved, else every 15 minutes, enabled. */
export function scheduleDraft(skill: SkillCardView): ScheduleDraft {
  const routine = skill.routine;
  const schedule = routine?.schedule;
  return {
    kind: schedule?.every === 'day' ? 'day' : 'minutes',
    minutes: schedule?.every === 'minutes' ? schedule.minutes : 15,
    time: schedule?.every === 'day' ? `${pad(schedule.hour)}:${pad(schedule.minute)}` : '09:00',
    enabled: routine ? routine.enabled : true,
    values: routine ? { ...routine.values } : {},
  };
}

/** The `skill.schedule` routine: secrets are never scheduled, only plain values. */
export function routineOf(draft: ScheduleDraft, skill: SkillCardView): RoutineInput {
  const [hour, minute] = (draft.time || '09:00').split(':');
  const schedule: Schedule = draft.kind === 'minutes'
    ? { every: 'minutes', minutes: Math.max(1, Math.trunc(draft.minutes) || 1) }
    : { every: 'day', hour: parseInt(hour ?? '', 10) || 0, minute: parseInt(minute ?? '', 10) || 0 };
  const values: Record<string, string> = {};
  for (const param of skill.params) {
    if (param.secret) continue;
    const value = draft.values[param.name] !== undefined ? draft.values[param.name] : (param.default ?? '');
    if (value) values[param.name] = value;
  }
  return { schedule, values, enabled: draft.enabled };
}

// ---- Review ------------------------------------------------------------------------------

export interface ReviewDraft {
  episodeId: string;
  name: string;
  removed: Record<string, boolean>;
  fixed: Record<string, boolean>;
  approvals: Record<string, boolean>;
  paramNames: Record<string, string>;
}

export function reviewDraft(review: ReviewView): ReviewDraft {
  const approvals: Record<string, boolean> = {};
  for (const step of review.steps) approvals[step.id] = step.requiresApproval;
  return { episodeId: review.episodeId, name: review.name, removed: {}, fixed: {}, approvals, paramNames: {} };
}

/** The engine's `ReviewEdits`, keyed by step id: removals, pinned values, changed gates, renamed parameters. */
export function reviewEdits(draft: ReviewDraft, review: ReviewView): ReviewEdits {
  const removed: string[] = [];
  const fixed: string[] = [];
  const approvals: Record<string, boolean> = {};
  const paramNames: Record<string, string> = {};
  for (const step of review.steps) {
    if (draft.removed[step.id]) { removed.push(step.id); continue; }
    if (draft.fixed[step.id]) fixed.push(step.id);
    if (draft.approvals[step.id] !== step.requiresApproval) approvals[step.id] = draft.approvals[step.id]!;
    const paramName = draft.paramNames[step.id];
    if (paramName) paramNames[step.id] = paramName;
  }
  return { name: draft.name, removed, fixed, approvals, paramNames };
}

export function stepText(labels: SkillsLabels, step: ReviewStepView): string {
  const key = step.kind === 'click' ? 'stepClick' : step.kind === 'setValue' ? 'stepType' : 'stepKeys';
  return fmt(labels, key, step.target);
}
