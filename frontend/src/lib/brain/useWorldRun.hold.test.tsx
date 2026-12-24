// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';
import { worldToolPlace } from './worldToolPlace';

const key = 7094;
const idle = getRunSnapshot(key);
afterEach(() => { applyRemoteRun(key, idle); });

const places = { appNodeIds: ['angular-19'], terminal: true };
const placeOf = (tool: string, args: unknown) => worldToolPlace(tool, args, places);
const step = (label: string, args: unknown) => ({ category: 'tool' as const, label, ts: new Date(99).toISOString(), args });

it('regression: file tools hold the agent at the app station between calls (the model thinking)', () => {
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_read_build_file', { path: 'web/src/main.ts' })],
    activity: { phase: 'thinking', step: 2, startedAt: 100 } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'thinking', focus: 'object:angular-19' });
});

it('regression: a composing build-file call with objectId holds the agent at that app\'s kiosk on a multi-app board', () => {
  const two = { appNodeIds: ['a', 'b'], terminal: true };
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_read_build_file', { path: 'x', objectId: 'b' })],
    activity: { phase: 'composing', label: 'canvas_write_build_file', objectId: 'b', bytes: 4000, step: 2, startedAt: 100 } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, (tool, args) => worldToolPlace(tool, args, two)));
  expect(result.current.worldState.agents[0]).toMatchObject({ tool: 'canvas_write_build_file', focus: 'object:b' });
});

it('regression: a settled run leaves its agent in the World, idle where it last worked', () => {
  const trace = [step('canvas_edit_build_file', { path: 'a.ts', objectId: 'angular-19' })];
  applyRemoteRun(key, { ...idle, running: true, trace, activity: { phase: 'thinking', step: 2, startedAt: 100 } });
  const { result, rerender } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  applyRemoteRun(key, { ...idle, running: false, trace });
  rerender();
  expect(result.current.worldState.agents).toHaveLength(1);
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'idle', focus: 'object:angular-19' });
});

it('a chat that has not run while the World is open shows no chat agent', () => {
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents).toHaveLength(0);
});

it('regression: build commands walk the agent to the terminal and file work walks it back to the app', () => {
  const trace = [step('canvas_write_build_file', { path: 'a.ts', objectId: 'angular-19' }), step('canvas_run_build_command', { command: 'npm run build' })];
  applyRemoteRun(key, { ...idle, running: true, trace, activity: { phase: 'thinking', step: 3, startedAt: 100 } });
  const { result, rerender } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]?.focus).toBe('canvas:terminal');
  applyRemoteRun(key, { ...idle, running: true, trace: [...trace, step('canvas_build_command_status', { id: 'job-1' })],
    activity: { phase: 'thinking', step: 4, startedAt: 200 } });
  rerender();
  expect(result.current.worldState.agents[0]?.focus).toBe('canvas:terminal');
  applyRemoteRun(key, { ...idle, running: true, trace: [...trace, step('canvas_edit_build_file', { path: 'a.ts', objectId: 'angular-19' })],
    activity: { phase: 'thinking', step: 5, startedAt: 300 } });
  rerender();
  expect(result.current.worldState.agents[0]?.focus).toBe('object:angular-19');
});
