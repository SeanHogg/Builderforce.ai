// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('../canvasLazyPanels', () => ({ EnvironmentsPanel: () => null }));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasDockContent } = await import('./CanvasDockContent');

afterEach(cleanup);

/* With no WebGL the Outline is the only way to work on the board: it locks and hides through the World bar's own two actions. */
it('regression: the Outline locks and hides an object through the actions the World uses, and lists a hidden one', () => {
  const editing = { toggleObjectsLock: vi.fn(), toggleObjectsHidden: vi.fn() };
  const gone = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, hidden: true, data: { kind: 'note', title: 'Brief', placementHidden: true, placementLocked: true } };
  render(<CanvasTestValues
    board={{ nodes: [gone] } as never}
    boardState={{ openObjectPicker: vi.fn(), openNodeInspector: vi.fn() } as never}
    sessionState={{ dockPanel: 'outline', closeDockPanel: vi.fn(), setOutlineHighlightIds: vi.fn() } as never}
    runtime={{}}
    actions={{ editing, files: {}, intake: {}, interaction: {} } as never}
  ><CanvasDockContent /></CanvasTestValues>);
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Brief' }));
  fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show' }));
  expect(editing.toggleObjectsLock).toHaveBeenCalledWith(['n1']);
  expect(editing.toggleObjectsHidden).toHaveBeenCalledWith(['n1']);
});
