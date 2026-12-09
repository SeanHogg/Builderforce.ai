import { describe, expect, it, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { composerCommandMetadata, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { MessageActions } from './MessageActions';

const labels = { replay: 'Send again', rateUp: 'Good', rateDown: 'Bad', copy: 'Copy', copied: 'Copied' } as never;
const message = (role: string, content: string, metadata: string | null): BrainMessage =>
  ({ id: 1, role, content, metadata, seq: 1, createdAt: '' });

function press(node: BrainMessage, role: 'user' | 'assistant', handlers: { onReplay?: () => void; onRunCommand?: (line: string) => void }) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  act(() => { root.render(<MessageActions message={node} role={role} text={node.content} labels={labels} {...handlers} />); });
  const button = el.querySelector<HTMLButtonElement>('button[aria-label="Send again"]');
  act(() => { button?.click(); });
  act(() => { root.unmount(); });
  el.remove();
  return Boolean(button);
}

describe('MessageActions: "send again" on a composer command row', () => {
  it('regression: re-runs a typed command as a command, never as a model turn', () => {
    const onReplay = vi.fn();
    const onRunCommand = vi.fn();
    const shown = press(message('user', '/starter-kit react-node', composerCommandMetadata({ kind: 'input', jobId: 'j1' })), 'user', { onReplay, onRunCommand });
    expect(shown).toBe(true);
    expect(onRunCommand).toHaveBeenCalledWith('/starter-kit react-node');
    expect(onReplay).not.toHaveBeenCalled();
  });

  it('an ordinary message still goes through the turn door\'s replay', () => {
    const onReplay = vi.fn();
    const onRunCommand = vi.fn();
    press(message('user', 'make it blue', null), 'user', { onReplay, onRunCommand });
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(onRunCommand).not.toHaveBeenCalled();
  });

  it('a surface that wires only run-command still offers the re-run', () => {
    const onRunCommand = vi.fn();
    const shown = press(message('user', '/help', composerCommandMetadata({ kind: 'input', jobId: 'j2' })), 'user', { onRunCommand });
    expect(shown).toBe(true);
    expect(onRunCommand).toHaveBeenCalledWith('/help');
  });
});
