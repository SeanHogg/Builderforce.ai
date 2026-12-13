// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { readTokenColors, STAGE_TOKENS } from '@builderforce/design-system/tokens';
import { useStageTokens } from './useStageTokens';

// Moved from the retired `creative/useThemeColors` test: the same cases (read a shell's tokens, fall back for an empty one,
// follow a theme flip), now on the ONE token reader.
const TABLE = { background: ['--canvas-board', '--stage-bg'], accent: ['--canvas-accent', '--stage-accent'] } as const;

afterEach(() => { document.body.innerHTML = ''; document.documentElement.removeAttribute('class'); });

describe('readTokenColors', () => {
  it('reads the own token, then the fallback token, then the text colour', () => {
    const el = document.createElement('div');
    el.style.color = 'rgb(7, 8, 9)';
    el.style.setProperty('--canvas-board', ' rgb(1, 2, 3) ');
    el.style.setProperty('--stage-accent', 'rgb(4, 5, 6)');
    document.body.append(el);
    expect(readTokenColors(el, TABLE)).toEqual({ background: 'rgb(1, 2, 3)', accent: 'rgb(4, 5, 6)' });
    expect(readTokenColors(el, STAGE_TOKENS).bg).toBe('rgb(7, 8, 9)');
  });
});

describe('useStageTokens', () => {
  it('is null without an element', () => {
    expect(renderHook(() => useStageTokens(null, TABLE)).result.current).toBeNull();
  });

  it('follows the element when its theme flips', async () => {
    const shell = document.createElement('section');
    shell.style.setProperty('--canvas-board', 'rgb(241, 245, 249)');
    shell.style.setProperty('--canvas-accent', 'rgb(224, 78, 60)');
    document.body.append(shell);
    const { result } = renderHook(() => useStageTokens(shell, TABLE));
    await waitFor(() => expect(result.current).toEqual({ background: 'rgb(241, 245, 249)', accent: 'rgb(224, 78, 60)' }));
    act(() => { shell.style.setProperty('--canvas-board', 'rgb(9, 17, 31)'); document.documentElement.className = 'dark'; });
    await waitFor(() => expect(result.current?.background).toBe('rgb(9, 17, 31)'));
  });
});
