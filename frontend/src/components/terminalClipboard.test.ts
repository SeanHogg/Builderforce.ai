import { describe, expect, it } from 'vitest';
import { isMacPlatform, readTerminalBuffer, terminalKeyAction, trimTrailingBlankLines, type TerminalKeyEventLike } from './terminalClipboard';

const key = (k: string, mods: Partial<TerminalKeyEventLike> = {}): TerminalKeyEventLike => ({
  type: 'keydown', key: k, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods,
});

const PC = { isMac: false };
const MAC = { isMac: true };

describe('terminalKeyAction (Windows / Linux)', () => {
  it('regression: Ctrl+C with a selection copies instead of sending ^C', () => {
    expect(terminalKeyAction(key('c', { ctrlKey: true }), { hasSelection: true, ...PC })).toBe('copy');
  });

  it('regression: Ctrl+C with nothing selected passes through as the interrupt', () => {
    expect(terminalKeyAction(key('c', { ctrlKey: true }), { hasSelection: false, ...PC })).toBe('pass');
  });

  it('Ctrl+Shift+C always copies', () => {
    expect(terminalKeyAction(key('C', { ctrlKey: true, shiftKey: true }), { hasSelection: false, ...PC })).toBe('copy');
  });

  it('Ctrl+V and Ctrl+Shift+V paste', () => {
    expect(terminalKeyAction(key('v', { ctrlKey: true }), { hasSelection: false, ...PC })).toBe('paste');
    expect(terminalKeyAction(key('V', { ctrlKey: true, shiftKey: true }), { hasSelection: false, ...PC })).toBe('paste');
  });

  it('leaves plain typing, other chords, Alt chords and the Windows key to xterm', () => {
    expect(terminalKeyAction(key('c'), { hasSelection: true, ...PC })).toBe('pass');
    expect(terminalKeyAction(key('d', { ctrlKey: true }), { hasSelection: true, ...PC })).toBe('pass');
    expect(terminalKeyAction(key('c', { ctrlKey: true, altKey: true }), { hasSelection: true, ...PC })).toBe('pass');
    expect(terminalKeyAction(key('c', { metaKey: true }), { hasSelection: true, ...PC })).toBe('pass');
  });
});

describe('terminalKeyAction (macOS)', () => {
  it('regression: Ctrl+C is ALWAYS the interrupt on a Mac, even with a selection', () => {
    expect(terminalKeyAction(key('c', { ctrlKey: true }), { hasSelection: true, ...MAC })).toBe('pass');
    expect(terminalKeyAction(key('c', { ctrlKey: true, shiftKey: true }), { hasSelection: true, ...MAC })).toBe('pass');
  });

  it('Cmd+C copies a selection and does nothing without one; Cmd+V pastes', () => {
    expect(terminalKeyAction(key('c', { metaKey: true }), { hasSelection: true, ...MAC })).toBe('copy');
    expect(terminalKeyAction(key('c', { metaKey: true }), { hasSelection: false, ...MAC })).toBe('pass');
    expect(terminalKeyAction(key('v', { metaKey: true }), { hasSelection: false, ...MAC })).toBe('paste');
    expect(terminalKeyAction(key('v', { ctrlKey: true }), { hasSelection: false, ...MAC })).toBe('pass');
  });
});

describe('terminalKeyAction keypress / keyup', () => {
  it('regression: a clipboard chord\'s keypress and keyup are swallowed, so no "c"/"v" leaks to the shell', () => {
    for (const type of ['keypress', 'keyup']) {
      expect(terminalKeyAction({ ...key('c', { ctrlKey: true }), type }, { hasSelection: true, ...PC })).toBe('swallow');
      expect(terminalKeyAction({ ...key('v', { ctrlKey: true }), type }, { hasSelection: false, ...PC })).toBe('swallow');
      expect(terminalKeyAction({ ...key('c', { metaKey: true }), type }, { hasSelection: true, ...MAC })).toBe('swallow');
    }
  });

  it('other keys\' keypress / keyup still reach xterm (Ctrl+C on a Mac included)', () => {
    expect(terminalKeyAction({ ...key('a'), type: 'keypress' }, { hasSelection: false, ...PC })).toBe('pass');
    expect(terminalKeyAction({ ...key('c', { ctrlKey: true }), type: 'keyup' }, { hasSelection: false, ...MAC })).toBe('pass');
  });
});

describe('isMacPlatform', () => {
  it('reads userAgentData first, then navigator.platform', () => {
    expect(isMacPlatform({ userAgentData: { platform: 'macOS' }, platform: 'Win32' })).toBe(true);
    expect(isMacPlatform({ platform: 'MacIntel' })).toBe(true);
    expect(isMacPlatform({ platform: 'iPad' })).toBe(true);
    expect(isMacPlatform({ userAgentData: { platform: 'Windows' } })).toBe(false);
    expect(isMacPlatform({ platform: 'Linux x86_64' })).toBe(false);
    expect(isMacPlatform(undefined)).toBe(false);
  });
});

describe('readTerminalBuffer', () => {
  const buffer = (rows: Array<string | [string, boolean]>) => ({
    length: rows.length,
    getLine: (index: number) => {
      const row = rows[index];
      if (row === undefined) return undefined;
      const [text, isWrapped] = typeof row === 'string' ? [row, false] : row;
      return { isWrapped, translateToString: (trim?: boolean) => (trim ? text.trimEnd() : text) };
    },
  });

  it('joins soft-wrapped rows, trims row padding and drops the empty viewport below the output', () => {
    expect(readTerminalBuffer(buffer(['$ npm run build   ', 'vite v5 building for prod', ['uction...', true], '', '   ', '']))).toBe(
      '$ npm run build\nvite v5 building for production...',
    );
  });

  it('keeps blank lines between output', () => {
    expect(readTerminalBuffer(buffer(['a', '', 'b']))).toBe('a\n\nb');
  });

  it('reads an empty buffer as empty text', () => {
    expect(readTerminalBuffer(buffer(['', '']))).toBe('');
  });
});

describe('trimTrailingBlankLines', () => {
  it('removes only the trailing blank lines', () => {
    expect(trimTrailingBlankLines(['', 'x', '', ' '])).toEqual(['', 'x']);
  });
});
