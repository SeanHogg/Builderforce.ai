import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasBoardMenuBody } from './CanvasBoardMenuBody';
import { CanvasTestValues } from './testing/CanvasTestValues';

/*
 * regression: on a phone the ••• menu fills the screen between the app bar and the navigation, and opening the outline or the
 * files from it left the menu up, over the panel the person had just asked for.
 */

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
vi.mock('./phase/PhaseFocusToggle', () => ({ PhaseFocusToggle: () => null }));
vi.mock('./canvasDocks', async (importOriginal) => ({ ...(await importOriginal<typeof import('./canvasDocks')>()), useCanvasDockTitle: () => (id: string) => `dock:${id}` }));

afterEach(cleanup);

function openOutline(phoneViewport: boolean) {
  const onDismiss = vi.fn();
  const toggleDockPanel = vi.fn();
  render(
    <CanvasTestValues
      boardState={{ phoneViewport, minimapOpen: false, showHidden: false, surfaceDef: { showsBoard: false }, canvasGesture: 'pan', connectionKind: 'flow', connectionStyle: 'smooth' } as never}
      sessionState={{ dockPanel: null, toggleDockPanel } as never}
      runtime={{ sectionTour: { openOffer: vi.fn() } } as never}
      actions={{ view: {}, intake: {}, files: {}, interaction: {} } as never}
    >
      <CanvasBoardMenuBody onDismiss={onDismiss} />
    </CanvasTestValues>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'dock:outline' }));
  expect(toggleDockPanel).toHaveBeenCalledWith('outline');
  return onDismiss;
}

describe('CanvasBoardMenuBody on a phone', () => {
  it('regression: opening the outline closes the full-screen menu that would cover it', () => {
    expect(openOutline(true)).toHaveBeenCalledTimes(1);
  });

  it('keeps the desktop popover open, where the panel opens beside it', () => {
    expect(openOutline(false)).not.toHaveBeenCalled();
  });
});
