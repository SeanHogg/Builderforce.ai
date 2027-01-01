import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { applyPreference, currentTheme } from '@/lib/theme';
import { CanvasBoardMenuBody } from './CanvasBoardMenuBody';
import { CanvasTestValues } from './testing/CanvasTestValues';

/* regression: a guest on a phone had no theme switch: the site header that holds it is not drawn on the session page. */

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
vi.mock('./phase/PhaseFocusToggle', () => ({ PhaseFocusToggle: () => null }));
vi.mock('./canvasDocks', async (importOriginal) => ({ ...(await importOriginal<typeof import('./canvasDocks')>()), useCanvasDockTitle: () => (id: string) => `dock:${id}` }));

afterEach(cleanup);

function openMenu(phoneViewport: boolean) {
  render(
    <CanvasTestValues
      boardState={{ phoneViewport, showHidden: false, surfaceDef: {}, canvasGesture: 'pan', connectionKind: 'flow', connectionStyle: 'smooth' } as never}
      sessionState={{ dockPanel: null, toggleDockPanel: vi.fn() } as never}
      runtime={{ sectionTour: { openOffer: vi.fn() } } as never}
      actions={{ view: {}, intake: {}, files: {}, interaction: {} } as never}
    >
      <CanvasBoardMenuBody onDismiss={vi.fn()} />
    </CanvasTestValues>,
  );
}

it('regression: on a phone the theme switch is in the menu and works', () => {
  applyPreference('dark');
  openMenu(true);
  fireEvent.click(screen.getByRole('button', { name: 'switchToLight' }));
  expect(currentTheme()).toBe('light');
  fireEvent.click(screen.getByRole('button', { name: 'switchToDark' }));
  expect(currentTheme()).toBe('dark');
});

it('a desktop has the switch in its header, so the menu has none', () => {
  openMenu(false);
  expect(screen.queryByRole('button', { name: /^switchTo/ })).toBeNull();
});

it('regression: the switch wears the look of the icons beside it alone, not the round header button too', () => {
  openMenu(true);
  const themeSwitch = screen.getByRole('button', { name: /^switchTo/ });
  expect(themeSwitch.className).toBe(screen.getByRole('button', { name: 'zoomIn' }).className);
  expect(themeSwitch).not.toHaveClass('theme-control');
  // The header class drew the lines of the icon; without it the icon brings them itself.
  expect(themeSwitch.querySelector('svg')).toHaveAttribute('stroke', 'currentColor');
  expect(themeSwitch.querySelector('svg')).toHaveAttribute('fill', 'none');
});
