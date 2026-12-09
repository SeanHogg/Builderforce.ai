import { describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import { CommandRuns, composerCommandMetadata, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { ComposerCommandReply } from './ComposerCommandReply';
import { useCommandRowRenderer } from './ComposerCommandRows';

function mount(ui: ReactElement): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => { root = createRoot(el); root.render(ui); });
  return { el, unmount: () => { act(() => { root.unmount(); }); el.remove(); } };
}

const replyRow = (reply: unknown, content: string): BrainMessage => ({
  id: 2, role: 'assistant', content, metadata: composerCommandMetadata({ kind: 'reply', jobId: 'j1', reply }),
} as BrainMessage);

const runs = new CommandRuns();

function Row({ message }: { message: BrainMessage }) {
  const render = useCommandRowRenderer({ runs, messages: [message], commands: undefined, onRun: vi.fn() });
  return <>{render(message)}</>;
}

describe('command reply rows with a malformed stored reply', () => {
  it('regression: a planted reply is not trusted: the row renders its content lines and never throws', () => {
    for (const planted of [{ kind: 'text', lines: 'not-an-array', actions: 7 }, { kind: 'help' }, 'str', 42, { kind: 'text', tone: 'info', lines: [{ x: 1 }] }]) {
      const { el, unmount } = mount(<Row message={replyRow(planted, 'Added the app.\nOpen it from the board.')} />);
      const lines = [...el.querySelectorAll('.bf-command-reply__line')].map((node) => node.textContent);
      expect(lines).toEqual(['Added the app.', 'Open it from the board.']);
      unmount();
    }
  });

  it('regression: a well formed stored reply is still drawn from the reply, not the content', () => {
    const { el, unmount } = mount(<Row message={replyRow({ kind: 'text', tone: 'info', lines: ['From reply'] }, 'From content')} />);
    expect(el.textContent).toContain('From reply');
    expect(el.textContent).not.toContain('From content');
    unmount();
  });

  it('regression: ComposerCommandReply itself does not throw when handed a reply that is not the shape it claims', () => {
    const bad = { kind: 'text', lines: null } as never;
    const { el, unmount } = mount(<ComposerCommandReply reply={bad} commands={undefined} onRun={vi.fn()} />);
    expect(el.querySelectorAll('.bf-command-reply__line')).toHaveLength(0);
    unmount();
  });
});
