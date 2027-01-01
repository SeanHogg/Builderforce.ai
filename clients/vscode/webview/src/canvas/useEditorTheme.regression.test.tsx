// @vitest-environment jsdom
/** The editor's theme reaches what stands in the World while it is open. */
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { useTheme } from '@/lib/useTheme';
import { act, cleanup, render, screen } from '../visualization/reactHarness.test-util';
import { useEditorTheme } from './useEditorTheme';

afterEach(cleanup);

it('regression: a theme changed while the World is open changes the colours of the Room design tab too', () => {
  let become!: (theme: 'light' | 'dark') => void;
  const Reader = () => <p data-testid="theme">{useTheme().theme}</p>;
  function Editor() {
    const [theme, set] = useState<'light' | 'dark'>('dark');
    become = set;
    useEditorTheme(theme);
    return <Reader />;
  }
  render(<Editor />);
  const shown = () => [document.documentElement.dataset.theme, screen.getByTestId('theme').textContent];
  expect(shown()).toEqual(['dark', 'dark']);
  act(() => become('light'));
  expect(shown()).toEqual(['light', 'light']);
  act(() => become('dark'));
  expect(shown()).toEqual(['dark', 'dark']);
});
