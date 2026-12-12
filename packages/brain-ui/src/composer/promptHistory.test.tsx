import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createComposerCommandRegistry, createComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import { BrainComposer } from './BrainComposer';
import {
  IDLE_CURSOR,
  PROMPT_HISTORY_CAP,
  historyOwnsArrow,
  normalizeHistory,
  stepHistory,
  userPromptHistory,
  type HistoryCursor,
} from './promptHistory';
import { usePromptHistory } from './usePromptHistory';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

// ── The pure stepping logic ─────────────────────────────────────────────────

describe('stepHistory', () => {
  const entries = ['one', 'two', 'three'];

  it('Up walks from the newest back to the oldest, one step per press, and stays at the oldest', () => {
    let cursor: HistoryCursor = IDLE_CURSOR;
    const seen: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const step = stepHistory(entries, cursor, 'up', 'draft')!;
      cursor = step.cursor;
      seen.push(step.value);
    }
    expect(seen).toEqual(['three', 'two', 'one', 'one', 'one']);
  });

  it('Down walks back toward the newest, then restores the draft typed before browsing', () => {
    let step = stepHistory(entries, IDLE_CURSOR, 'up', 'my draft')!;
    step = stepHistory(entries, step.cursor, 'up', step.value)!;
    expect(step.value).toBe('two');
    step = stepHistory(entries, step.cursor, 'down', step.value)!;
    expect(step.value).toBe('three');
    step = stepHistory(entries, step.cursor, 'down', step.value)!;
    expect(step.value).toBe('my draft');
    expect(step.cursor).toEqual(IDLE_CURSOR);
  });

  it('is not history\'s press when there is nothing to recall, or Down while not browsing', () => {
    expect(stepHistory([], IDLE_CURSOR, 'up', '')).toBeNull();
    expect(stepHistory(entries, IDLE_CURSOR, 'down', 'x')).toBeNull();
  });
});

describe('userPromptHistory / normalizeHistory', () => {
  it('keeps only the person\'s own user rows, oldest first', () => {
    const rows = [
      { role: 'user', content: 'first' },
      { role: 'assistant', content: 'reply' },
      { role: 'tool', content: '' },
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'second' },
    ];
    expect(userPromptHistory(rows)).toEqual(['first', 'second']);
  });

  it('excludes injected user turns (a Resume continuation)', () => {
    const rows = [
      { role: 'user', content: 'mine' },
      { role: 'user', content: 'Resume: brief', metadata: JSON.stringify({ injected: true }) },
    ];
    expect(userPromptHistory(rows)).toEqual(['mine']);
  });

  it('skips empty entries and consecutive duplicates (a repeat after something else stays)', () => {
    expect(normalizeHistory(['a', 'a', '', '  ', 'b', 'a', 'a'])).toEqual(['a', 'b', 'a']);
  });

  it('caps the list at the most recent 100', () => {
    const many = Array.from({ length: 150 }, (_, i) => `m${i}`);
    const out = normalizeHistory(many);
    expect(out).toHaveLength(PROMPT_HISTORY_CAP);
    expect(out[0]).toBe('m50');
    expect(out[99]).toBe('m149');
  });
});

describe('historyOwnsArrow', () => {
  it('Up: empty box, caret at 0, or browsing; Down: caret at the end, or browsing; a selection is never history\'s', () => {
    expect(historyOwnsArrow('up', '', 0, 0, false)).toBe(true);
    expect(historyOwnsArrow('up', 'ab\ncd', 0, 0, false)).toBe(true);
    expect(historyOwnsArrow('up', 'ab\ncd', 1, 1, false)).toBe(false);
    expect(historyOwnsArrow('up', 'ab\ncd', 4, 4, true)).toBe(true);
    expect(historyOwnsArrow('down', 'ab\ncd', 5, 5, false)).toBe(true);
    expect(historyOwnsArrow('down', 'ab\ncd', 1, 1, false)).toBe(false);
    expect(historyOwnsArrow('down', 'ab\ncd', 1, 1, true)).toBe(true);
    expect(historyOwnsArrow('up', 'abc', 0, 2, false)).toBe(false);
    expect(historyOwnsArrow('down', 'abc', 0, 3, true)).toBe(false);
  });
});

// ── The hook, on a real textarea ────────────────────────────────────────────

let root: Root | null = null;
let host: HTMLDivElement | null = null;
afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function Harness({ entries, blocked = false, initial = '' }: { entries: readonly string[]; blocked?: boolean; initial?: string }) {
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const history = usePromptHistory({ entries, value, setValue, textareaRef: ref, blocked });
  return <textarea ref={ref} value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { history.onKeyDown(e); }} />;
}

function mountHarness(props: { entries: readonly string[]; blocked?: boolean; initial?: string }) {
  host = document.createElement('div');
  document.body.appendChild(host);
  act(() => {
    root = createRoot(host!);
    root.render(<Harness {...props} />);
  });
  return host.querySelector('textarea')!;
}

function type(textarea: HTMLTextAreaElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(textarea, text);
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function press(textarea: HTMLTextAreaElement, key: string, init: KeyboardEventInit & { keyCode?: number } = {}): KeyboardEvent {
  const { keyCode, ...rest } = init;
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...rest });
  if (keyCode !== undefined) Object.defineProperty(event, 'keyCode', { value: keyCode });
  act(() => { textarea.dispatchEvent(event); });
  return event;
}

describe('usePromptHistory', () => {
  const entries = ['first', 'second'];

  it('Up recalls the newest message into the box with the caret at the end; Down returns to the draft', () => {
    const textarea = mountHarness({ entries });
    type(textarea, 'half typed');
    textarea.setSelectionRange(0, 0); // Up recalls from caret index 0 (changed: it used to take Up on the first line)
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(true);
    expect(textarea.value).toBe('second');
    expect(textarea.selectionStart).toBe('second'.length);
    expect(textarea.selectionEnd).toBe('second'.length);
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('first');
    press(textarea, 'ArrowDown');
    expect(textarea.value).toBe('second');
    press(textarea, 'ArrowDown');
    expect(textarea.value).toBe('half typed');
  });

  it('Up on an empty box recalls; Down while not browsing does nothing', () => {
    const textarea = mountHarness({ entries });
    expect(press(textarea, 'ArrowDown').defaultPrevented).toBe(false);
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('second');
  });

  it('regression: arrow keys still move the caret inside a multi-line prompt', () => {
    const textarea = mountHarness({ entries });
    type(textarea, 'line one\nline two\nline three');
    // Caret on the middle line: neither arrow belongs to history.
    textarea.setSelectionRange(12, 12);
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(false);
    expect(press(textarea, 'ArrowDown').defaultPrevented).toBe(false);
    expect(textarea.value).toBe('line one\nline two\nline three');
    // First line: Down is not history's (not browsing); last line: Up is not history's.
    textarea.setSelectionRange(3, 3);
    expect(press(textarea, 'ArrowDown').defaultPrevented).toBe(false);
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(false);
    expect(textarea.value).toBe('line one\nline two\nline three');
  });

  it('acts at caret index 0 of a multi-line draft for Up and keeps the draft for Down', () => {
    const textarea = mountHarness({ entries });
    type(textarea, 'a\nb');
    textarea.setSelectionRange(0, 0);
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(true);
    expect(textarea.value).toBe('second');
    press(textarea, 'ArrowDown');
    expect(textarea.value).toBe('a\nb');
  });

  it('regression: Up inside a long wrapped single-line prompt moves the caret, not history', () => {
    const textarea = mountHarness({ entries });
    type(textarea, 'word '.repeat(80).trim());
    textarea.setSelectionRange(150, 150); // on the first LOGICAL line, but visually wrapped
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(false);
    expect(textarea.value.startsWith('word word')).toBe(true);
    // Down mid-line is the caret's too.
    textarea.setSelectionRange(150, 150);
    expect(press(textarea, 'ArrowDown').defaultPrevented).toBe(false);
    // At the very start, Up is history's.
    textarea.setSelectionRange(0, 0);
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(true);
    expect(textarea.value).toBe('second');
  });

  it('ignores modifier keys and a non-collapsed selection', () => {
    const textarea = mountHarness({ entries });
    for (const init of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(press(textarea, 'ArrowUp', init).defaultPrevented).toBe(false);
    }
    expect(textarea.value).toBe('');
    type(textarea, 'abc');
    textarea.setSelectionRange(0, 2);
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(false);
  });

  it('ignores keys during IME composition', () => {
    const textarea = mountHarness({ entries });
    expect(press(textarea, 'ArrowUp', { isComposing: true }).defaultPrevented).toBe(false);
    expect(press(textarea, 'ArrowUp', { keyCode: 229 }).defaultPrevented).toBe(false);
    expect(textarea.value).toBe('');
  });

  it('stands down while a popup owns the arrow keys (blocked)', () => {
    const textarea = mountHarness({ entries, blocked: true });
    expect(press(textarea, 'ArrowUp').defaultPrevented).toBe(false);
    expect(textarea.value).toBe('');
  });

  it('editing a recalled entry turns it into the draft; history is untouched', () => {
    const textarea = mountHarness({ entries });
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('second');
    type(textarea, 'second!');
    textarea.setSelectionRange(0, 0); // Up needs caret index 0 once the recalled text is edited
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('second');
    press(textarea, 'ArrowDown');
    expect(textarea.value).toBe('second!');
  });

  it('a send (the box emptied) resets browsing', () => {
    const textarea = mountHarness({ entries });
    press(textarea, 'ArrowUp');
    type(textarea, '');
    // Browsing restarted: Down is not history's, Up recalls the newest again.
    expect(press(textarea, 'ArrowDown').defaultPrevented).toBe(false);
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('second');
  });

  it('a different chat (a different list) resets browsing', () => {
    const textarea = mountHarness({ entries });
    press(textarea, 'ArrowUp');
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('first');
    act(() => { root!.render(<Harness entries={['other chat']} />); });
    type(textarea, '');
    press(textarea, 'ArrowUp');
    expect(textarea.value).toBe('other chat');
  });
});

// ── Through the real composer ───────────────────────────────────────────────

const registry = createComposerCommandRegistry(
  [
    { id: 'status', syntax: '/status', args: [], example: '/status' },
    { id: 'help', syntax: '/help', args: [], example: '/help' },
  ],
  { describe: (id) => `About ${id}` },
);
const help = registry.help();

function mountComposer(historyEntries: readonly string[], commands = false) {
  const store = createComposerDraftStore();
  host = document.createElement('div');
  document.body.appendChild(host);
  act(() => {
    root = createRoot(host!);
    root.render(
      <BrainComposer
        draftStore={store}
        onSubmit={vi.fn()}
        options={commands ? { commands: { help, onChoose: vi.fn() } } : {}}
        historyEntries={historyEntries}
      />,
    );
  });
  return { store, textarea: host.querySelector('textarea')! };
}

describe('BrainComposer prompt history wiring', () => {
  it('Up recalls the chat\'s earlier messages into the box', () => {
    const { store, textarea } = mountComposer(['hello', 'world']);
    press(textarea, 'ArrowUp');
    expect(store.get()).toBe('world');
    press(textarea, 'ArrowUp');
    expect(store.get()).toBe('hello');
  });

  it('regression: the slash menu keeps its own arrow-key navigation', () => {
    const { store, textarea } = mountComposer(['an earlier message'], true);
    type(textarea, '/');
    const selected = () => host!.querySelector('[role="option"][aria-selected="true"]')?.textContent ?? '';
    const first = selected();
    expect(first).not.toBe('');
    press(textarea, 'ArrowDown');
    expect(selected()).not.toBe(first);
    press(textarea, 'ArrowUp');
    expect(selected()).toBe(first);
    // The menu took the arrows: nothing was recalled into the box.
    expect(store.get()).toBe('/');
  });
});
