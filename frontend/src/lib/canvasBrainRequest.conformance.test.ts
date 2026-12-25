import { describe, expect, it, vi } from 'vitest';
import { canvasRequestViolations } from '@seanhogg/builderforce-brain-embedded';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import { buildCanvasBrainRequest, type CanvasBrainRequestInput } from './canvasBrainRequest';

/**
 * The frontend half of PRD 51's cross-surface claim: the canvas builds exactly the request the brain-embedded conformance test mirrors.
 * Both assert the ONE invariant list, `canvasRequestViolations` (shared fields set, entryPoint 'canvas', a string run key means no
 * server chat, no surface-owned model port or turn budget, effort and thinking forwarded).
 */
vi.mock('@seanhogg/builderforce-brain-embedded', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-brain-embedded')>()),
  resolveBrainStream: () => async () => ({ text: '', toolCalls: [], finishReason: 'stop' }),
}));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

vi.mock('./exportApi', () => ({ exportPptx: vi.fn() }));

it('stages a deck on the current board and exports that same content', async () => {
  const { exportPptx } = await import('./exportApi');
  const run = vi.fn(async () => ({ proposed: true }));
  const options = input();
  options.state.byName = new Map([['canvas_add_object', { run } as never]]);
  const request = buildCanvasBrainRequest(options);
  const deck = { title: 'Launch', markdown: '## Status\n- Ready' };
  await request.persistence.deliverSlides!(deck);
  expect(run).toHaveBeenCalledWith({ kind: 'slides', title: deck.title, fields: { markdown: deck.markdown } });
  expect(exportPptx).toHaveBeenCalledWith(deck.markdown, deck.title);
});

function input(overrides: Partial<CanvasBrainRequestInput> = {}): CanvasBrainRequestInput {
  const notices = {} as CanvasBrainRequestInput['state']['notices'];
  return {
    prompt: 'add an object',
    canvasSnapshot: 'Board snapshot: (empty)',
    persistence: 'server',
    catalog: { actions: [], wireToolNames: [] },
    state: newCanvasTurnState({ prompt: 'add an object', notices, actions: [], canvasSnapshot: 'Board snapshot: (empty)' }),
    history: [],
    effort: 'balanced',
    thinking: false,
    autoApprove: () => false,
    runPersistence: { sendMessages: async () => [] },
    // No `pickFallbackModel` by default: the web chat omits it for policy `none` (the case a test overrides).
    afterSettle: () => undefined,
    ...overrides,
  };
}

describe('buildCanvasBrainRequest conforms to the shared canvas-request invariants', () => {
  it('regression: the real canvas request holds every shared invariant', () => {
    expect(canvasRequestViolations(buildCanvasBrainRequest(input()), { effort: 'balanced', thinking: false })).toEqual([]);
  });

  it('regression: effort and thinking are forwarded (a thorough, thinking turn still conforms)', () => {
    const request = buildCanvasBrainRequest(input({ effort: 'thorough', thinking: true }));
    expect(canvasRequestViolations(request, { effort: 'thorough', thinking: true })).toEqual([]);
  });

  it('regression: a guest (local) board conforms too, on the same builder', () => {
    expect(canvasRequestViolations(buildCanvasBrainRequest(input({ persistence: 'local' })), { effort: 'balanced', thinking: false })).toEqual([]);
  });

  it('regression: pickFallbackModel rides the request; its absence is a violation only under auto-select, never under policy none', () => {
    const shaping = { effort: 'balanced' as const, thinking: false };
    const pickFallbackModel = () => 'gw/next';
    const auto = { policy: { mode: 'auto-select' as const, candidates: ['gw/next'], notify: true } };
    const none = { policy: { mode: 'none' as const, candidates: [], notify: false } };
    const withSelector = buildCanvasBrainRequest(input({ pickFallbackModel }));
    expect(withSelector.pickFallbackModel).toBe(pickFallbackModel);
    expect(canvasRequestViolations(withSelector, shaping, auto)).toEqual([]);
    const without = buildCanvasBrainRequest(input());
    expect(without.pickFallbackModel).toBeUndefined();
    expect(canvasRequestViolations(without, shaping, none)).toEqual([]);
    expect(canvasRequestViolations(without, shaping, auto)).toEqual([expect.stringContaining('pickFallbackModel')]);
  });

  it('regression: a request hook is found by the tool\'s wire name too (the same lookup as the editor)', () => {
    const onRequested = vi.fn();
    const actions = [{ name: 'spawn_agent', wireName: 'builderforce__spawn_agent', description: '', parameters: {}, mutates: true, run: () => '', onRequested }];
    const notices = {} as CanvasBrainRequestInput['state']['notices'];
    const state = newCanvasTurnState({ prompt: 'p', notices, actions, canvasSnapshot: '' });
    const request = buildCanvasBrainRequest(input({ state, catalog: { actions, wireToolNames: [] } }));
    request.onToolsRequested?.([{ id: 'c1', name: 'builderforce__spawn_agent', args: { task: 't' } }]);
    expect(onRequested).toHaveBeenCalledWith({ task: 't' }, 'c1');
  });

  it('regression: windowSources, when passed, ride the request (the web chat\'s window-fit port)', () => {
    const windowSources = { cloud: () => 8_000 };
    expect(buildCanvasBrainRequest(input({ windowSources })).windowSources).toBe(windowSources);
    expect(buildCanvasBrainRequest(input()).windowSources).toBeUndefined();
  });
});
