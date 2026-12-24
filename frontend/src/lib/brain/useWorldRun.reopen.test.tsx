// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { applyRemoteRun, getRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { useWorldRun } from './useWorldRun';
import { worldToolPlace } from './worldToolPlace';

const key = 7095;
const idle = getRunSnapshot(key);
afterEach(() => { applyRemoteRun(key, idle); });

const step = (label: string, args: unknown) => ({ category: 'tool' as const, label, ts: new Date(99).toISOString(), args });

it('regression: opening the World after a chat ran shows its agent idle at its last place', () => {
  const places = { appNodeIds: ['angular-19'], terminal: true };
  // The chat ran and settled before this World was open.
  applyRemoteRun(key, { ...idle, running: false, trace: [step('canvas_run_build_command', { command: 'npm start' })] });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, (tool, args) => worldToolPlace(tool, args, places)));
  expect(result.current.worldState.agents).toHaveLength(1);
  expect(result.current.worldState.agents[0]).toMatchObject({ state: 'idle', focus: 'canvas:terminal' });
});

it('regression: a diagram or link tool in flight places its agent at the object it names', () => {
  const board = { appNodeIds: ['angular-19'], objectIds: ['angular-19', 'prd'], terminal: true };
  // The live activity names the object from the call's `sourceObjectId` / `sourceId` (brain-embedded `toolObjectIds`).
  applyRemoteRun(key, { ...idle, running: true, activity: { phase: 'composing', label: 'canvas_generate_diagram', objectId: 'prd', bytes: 40, step: 1, startedAt: 1 } });
  const { result } = renderHook(() => useWorldRun(key, undefined, undefined, (tool, args) => worldToolPlace(tool, args, board)));
  expect(result.current.worldState.agents[0]).toMatchObject({ tool: 'canvas_generate_diagram', focus: 'object:prd' });
});

it('worldToolPlace reads a link\'s sourceId through the same object reading', () => {
  const board = { appNodeIds: [], objectIds: ['prd', 'spec'], terminal: false };
  expect(worldToolPlace('canvas_link_objects', { sourceId: 'prd', targetId: 'spec' }, board)).toBe('object:prd');
  expect(worldToolPlace('canvas_link_objects', { objectId: 'ghost', sourceObjectId: 'spec' }, board)).toBe('object:spec');
});
