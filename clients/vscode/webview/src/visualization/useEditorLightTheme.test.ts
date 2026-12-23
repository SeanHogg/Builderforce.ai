// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from './reactHarness.test-util';
import { isEditorLightTheme, useEditorLightTheme } from './useEditorLightTheme';

afterEach(() => { document.body.className = ''; });

describe('useEditorLightTheme', () => {
  it('reads light and high-contrast light as light', () => {
    document.body.className = 'vscode-light';
    expect(isEditorLightTheme()).toBe(true);
    document.body.className = 'vscode-high-contrast-light';
    expect(isEditorLightTheme()).toBe(true);
    document.body.className = 'vscode-dark';
    expect(isEditorLightTheme()).toBe(false);
  });

  it('regression: follows the editor when the person switches theme, without a re-render from anywhere else', async () => {
    document.body.className = 'vscode-dark';
    const { result } = renderHook(() => useEditorLightTheme());
    expect(result.current).toBe(false);
    // MutationObserver callbacks run as microtasks.
    await act(async () => { document.body.className = 'vscode-light'; await Promise.resolve(); });
    expect(result.current).toBe(true);
    await act(async () => { document.body.className = 'vscode-dark'; await Promise.resolve(); });
    expect(result.current).toBe(false);
  });
});
