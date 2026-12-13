import { describe, expect, it } from 'vitest';
import {
  canvasAddKindProblem,
  canvasTitleTwin,
  canvasUpdateKindProblem,
  emptyShellProblem,
  isAuthored,
  TITLE_IS_CONTENT_KINDS,
} from './canvasAuthoringGates.js';

describe('emptyShellProblem', () => {
  it('refuses a title-only artifact, accepts one with content, exempts legitimately empty kinds', () => {
    expect(emptyShellProblem('kpi', { title: 'MRR' }, ['value', 'target'])).toContain('empty shell');
    expect(emptyShellProblem('kpi', { title: 'MRR', value: 4 }, ['value', 'target'])).toBeNull();
    expect(emptyShellProblem('dataset', { title: 'Imports' }, ['rows'])).toBeNull();
    expect(emptyShellProblem('kpi', { title: 'MRR' }, ['value'], 'GUIDANCE')).toContain('GUIDANCE');
  });
  it('needs the message body of an email, however much else is written', () => {
    expect(emptyShellProblem('email', { subject: 'Raise' }, ['subject', 'bodyText'])).toContain('bodyText');
    expect(emptyShellProblem('email', { bodyText: 'Hi' }, ['subject', 'bodyText'])).toBeNull();
  });
});

describe('isAuthored / TITLE_IS_CONTENT_KINDS', () => {
  it('reads blank as not authored', () => {
    expect(isAuthored('  ')).toBe(false);
    expect(isAuthored([])).toBe(false);
    expect(isAuthored({ a: 1 })).toBe(true);
    expect(TITLE_IS_CONTENT_KINDS.has('sticky')).toBe(true);
  });
});

describe('canvasAddKindProblem / canvasUpdateKindProblem', () => {
  it('names the tool that does the job for a misrouted request', () => {
    expect(canvasAddKindProblem('image', { title: 'Logo' })).toBeTruthy();
    expect(canvasAddKindProblem('image', { outputUrl: 'https://cdn.example.com/a.png' })).toBeNull();
    expect(canvasAddKindProblem('game', { title: 'Snake' })).toBeTruthy();
    expect(canvasAddKindProblem('course', { title: 'x' }, 'MODULES')).toContain('MODULES');
    expect(canvasAddKindProblem('course', { course: { modules: [] } })).toBeNull();
    expect(canvasAddKindProblem('note', { title: 'x' })).toBeNull();
  });
  it('refuses an update that leaves a room an empty shell', () => {
    expect(canvasUpdateKindProblem('room', { title: 'Hall' })).toContain('empty shell');
    expect(canvasUpdateKindProblem('room', { roomLayout: 'boardroom' })).toBeNull();
    expect(canvasUpdateKindProblem('note', {})).toBeNull();
  });
});

describe('canvasTitleTwin', () => {
  const objects = [{ id: 'a', kind: 'note', title: 'Plan' }, { id: 's', kind: 'sticky', title: 'Plan' }, { id: 'h', kind: 'note', title: 'Hidden', hidden: true }];
  it('matches same kind and name case-insensitively; untitled, title-is-content and hidden match nothing', () => {
    expect(canvasTitleTwin('note', ' plan ', objects)?.id).toBe('a');
    expect(canvasTitleTwin('note', '', objects)).toBeUndefined();
    expect(canvasTitleTwin('sticky', 'Plan', objects)).toBeUndefined();
    expect(canvasTitleTwin('note', 'Hidden', objects)).toBeUndefined();
    expect(canvasTitleTwin('sticky', 'Plan', objects, () => false)?.id).toBe('s');
  });
});
