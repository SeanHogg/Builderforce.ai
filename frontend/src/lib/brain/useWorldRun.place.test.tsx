// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';
import { worldToolPlace } from './worldToolPlace';

const key = 7093;
const idle = getRunSnapshot(key);
afterEach(() => { applyRemoteRun(key, idle); });

const places = { appNodeIds: ['angular-19'], terminal: true };
const placeOf = (tool: string, args: unknown) => worldToolPlace(tool, args, places);
const step = (label: string, args: unknown) => ({ category: 'tool' as const, label, ts: new Date(99).toISOString(), args });

it('regression: a canvas_write_build_file step stands the chat agent at its build\'s kiosk', () => {
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_write_build_file', { path: 'src/main.ts', content: 'x' })] });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]).toMatchObject({ tool: 'canvas_write_build_file', focus: 'object:angular-19' });
});

it('regression: a shell tool step stands the chat agent at the Terminal kiosk', () => {
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_run_build_command', { command: 'npm test' })] });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]?.focus).toBe('canvas:terminal');
});

it('regression: the live step\'s tool names its place too', () => {
  applyRemoteRun(key, { ...idle, running: true, activity: { phase: 'tool', label: 'canvas_edit_build_file', step: 1, startedAt: 100 } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]?.focus).toBe('object:angular-19');
});

it('regression: an approval of a shell command waits at the Terminal (M:1356)', () => {
  applyRemoteRun(key, { ...idle, running: true, pendingConfirm: { name: 'canvas_run_build_command', args: { command: 'npm i' } } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'waiting', focus: 'canvas:terminal' });
});

it('regression: a card tool after a build write walks the agent from the kiosk to that card', () => {
  const board = { appNodeIds: ['angular-19'], objectIds: ['angular-19', 'prd'], terminal: true };
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_write_build_file', { path: 'a.ts' }), step('canvas_update_object', { objectId: 'prd', fields: {} })] });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, (tool, args) => worldToolPlace(tool, args, board)));
  expect(result.current.worldState.agents[0]?.focus).toBe('object:prd');
});

it('regression: a live build step that cannot tell its build (several, no objectId) leaves the last kiosk rather than keep a stale place', () => {
  const two = { appNodeIds: ['a', 'b'], terminal: false };
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_write_build_file', { path: 'x', objectId: 'b' })],
    activity: { phase: 'tool', label: 'canvas_edit_build_file', step: 2, startedAt: 100 } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, (tool, args) => worldToolPlace(tool, args, two)));
  expect(result.current.worldState.agents[0]?.focus).toBeUndefined();
});

it('regression: on a board World a later step naming no place leaves the kiosk', () => {
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_write_build_file', { path: 'a.ts' }), step('web_search', { query: 'x' })] });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, placeOf));
  expect(result.current.worldState.agents[0]).toMatchObject({ tool: 'web_search' });
  expect(result.current.worldState.agents[0]?.focus).toBeUndefined();
});

it('without places a build tool step moves no one (as before)', () => {
  applyRemoteRun(key, { ...idle, running: true, trace: [step('canvas_write_build_file', { path: 'src/main.ts' })] });
  const { result } = renderHook(() => useWorldRun(key));
  expect(result.current.worldState.agents[0]?.focus).toBeUndefined();
});
