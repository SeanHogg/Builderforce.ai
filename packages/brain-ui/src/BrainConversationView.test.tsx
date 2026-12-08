import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BrainMessage, BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { BrainConversationView, type BrainConversationSource } from './BrainConversationView';

const at = (n: number) => new Date(1_700_000_000_000 + n * 1000).toISOString();
const msg = (id: number, role: string, content: string, metadata: string | null = null): BrainMessage => ({ id, role, content, metadata, seq: id, createdAt: at(id) });

/** A canvas turn's persisted STEP row (`metadata.step` becomes a durable `role:'tool'` row). */
const canvasStepRow = (id: number): BrainMessage =>
  msg(id, 'tool', 'canvas.addObject', JSON.stringify({ kind: 'step', category: 'tool', label: 'canvas.addObject', args: { title: 'Box' }, result: 'ok', ts: at(id) }));

const trace: BrainTraceEvent[] = [
  { ts: at(2), category: 'llm', label: 'turn 1', durationMs: 4000 },
  { ts: at(3), category: 'tool', label: 'read_file', args: { path: 'a.ts' }, result: 'ok' },
  { ts: at(4), category: 'message', label: 'run.retry', result: { reason: 'truncated', attempt: 1, max: 2, finishReason: 'length', model: 'm' } },
];

const conv = (over: Partial<BrainConversationSource> = {}): BrainConversationSource => ({
  // The reply lands after every execution of its turn (ids are the fixtures' clock).
  messages: [msg(1, 'user', 'draw a box'), canvasStepRow(2), msg(9, 'assistant', 'Done.')],
  trace,
  streamingText: '',
  sending: false,
  activity: null,
  pendingTurn: null,
  servedBy: undefined,
  loadingMessages: false,
  ...over,
});

const render = (source: BrainConversationSource, showExecutionSteps: boolean) =>
  renderToStaticMarkup(<BrainConversationView conv={source} showExecutionSteps={showExecutionSteps} />);

describe('<BrainConversationView> execution steps', () => {
  it('regression: default ON draws ONE collapsed group holding the steps, the retry line and the persisted canvas step', () => {
    const html = render(conv(), true);
    expect(html.match(/bf-tl__item--tool-group/g)).toHaveLength(1);
    // Collapsed: a native disclosure that is not open.
    expect(html).toContain('<details class="bf-tl__tool-group">');
    expect(html).not.toContain('<details class="bf-tl__tool-group" open');
    expect(html).toContain('Thought for 4s');
    expect(html).toContain('1 retried');
    expect(html).toContain('bf-tl__retry-line');
    expect(html).toContain('canvas.addObject');
    // The group sits ABOVE the reply it belongs to.
    expect(html.indexOf('bf-tl__item--tool-group')).toBeLessThan(html.indexOf('Done.'));
  });

  it('regression: OFF hides the canvas step rows, the run.retry line and the thinking marker entirely', () => {
    const html = render(conv(), false);
    expect(html).not.toContain('bf-tl__item--tool-group');
    expect(html).not.toContain('bf-tl__retry-line');
    expect(html).not.toContain('canvas.addObject');
    expect(html).not.toContain('read_file');
    expect(html).not.toContain('Thought for');
    // The conversation itself stays.
    expect(html).toContain('draw a box');
    expect(html).toContain('Done.');
  });

  it('keeps an error visible with the steps off (it is the conversation, not an execution)', () => {
    const failing = conv({ trace: [{ ts: at(5), category: 'error', label: 'agent.run', result: 'The provider returned 500.' }] });
    expect(render(failing, false)).toContain('The provider returned 500.');
  });

  it('streams the reply only while the run is live, and a host can override the running flag', () => {
    expect(render(conv({ streamingText: 'half a sen', sending: true }), true)).toContain('half a sen');
    expect(render(conv({ streamingText: 'half a sen', sending: false }), true)).not.toContain('half a sen');
    const html = renderToStaticMarkup(<BrainConversationView conv={conv({ streamingText: 'from a teammate', sending: false })} showExecutionSteps running />);
    expect(html).toContain('from a teammate');
  });

  it('draws the turn just sent before its row is saved', () => {
    const html = render(conv({ messages: [], trace: [], pendingTurn: { text: 'make it blue' } }), true);
    expect(html).toContain('make it blue');
  });

  it('regression: a rating that could not be saved is a passive status notice with its own dismiss, not an alert', () => {
    const html = renderToStaticMarkup(
      <BrainConversationView conv={conv({ ratingNotice: 'Could not save your rating: 500', clearRatingNotice: () => undefined })} showExecutionSteps noticeDismissLabel="Dismiss" />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('Could not save your rating: 500');
    expect(html).toContain('aria-label="Dismiss"');
    expect(html).not.toContain('role="alert"');
  });

  it('draws no notice when there is none', () => {
    expect(render(conv(), true)).not.toContain('role="status"');
  });
});
