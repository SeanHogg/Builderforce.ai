// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { AGENT_WORLD_COPY_EN } from '@builderforce/knowledge-graph-view';
import { ObjectPanel } from '@builderforce/knowledge-graph-view/testing';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const { surfacePanelView } = await import('./useSurfacePanelView');
const { BoardPanelFrame } = await import('./BoardPanelFrame');
const { slotFollowStyle, slotFollowZIndex } = await import('./useFollowSlot');

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const RECT = { left: 56, top: 120, width: 480, height: 600, right: 536, bottom: 720, x: 56, y: 120, toJSON: () => ({}) } as DOMRect;

/** The ONE board: counts its mounts, so a second instance or a re-mount is caught. */
const mounts = { count: 0 };
function Board() {
  useEffect(() => { mounts.count += 1; }, []);
  return <div data-testid="the-board" />;
}

/**
 * The stage in small: the World (with its ONE object panel while the Board is open in it) and the stage's kept-mounted board,
 * laid over that panel's page frame exactly as `CanvasStageRegion` wires it (one `objectSlot` frame, the Board's surface open).
 */
function Stage({ boardOpen }: { boardOpen: boolean }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const view = boardOpen ? surfacePanelView({ title: 'Board', body: null, onClose: () => undefined, bodySlot: setSlot }) : null;
  return <>
    <div data-testid="world">{view ? <ObjectPanel copy={AGENT_WORLD_COPY_EN} view={view} /> : null}</div>
    <BoardPanelFrame slot={boardOpen ? slot : null}><Board /></BoardPanelFrame>
  </>;
}

describe('regression: the Board opens in the World\'s ONE object panel, the World still mounted, the board never mounted twice', () => {
  it('regression: opening the Board lays the ONE kept-mounted board over the panel\'s page frame, and closing hands it back', () => {
    mounts.count = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(RECT);
    const { rerender } = render(<Stage boardOpen={false} />);
    const frame = screen.getByTestId('canvas-board-frame');
    const parent = frame.parentElement;
    expect(frame.style.position).toBe('');

    rerender(<Stage boardOpen />);
    // The World is still mounted, and the Board is its object panel...
    const world = screen.getByTestId('world');
    const panel = screen.getByTestId('agent-world-object');
    expect(world).toContainElement(panel);
    // ...whose page frame is empty: the board is not mounted a second time inside it...
    expect(screen.getByTestId('agent-world-object-slot').childElementCount).toBe(0);
    expect(screen.getAllByTestId('the-board')).toHaveLength(1);
    // ...it is the same board, in the same parent, laid exactly over the frame.
    expect(frame.parentElement).toBe(parent);
    expect(frame).toHaveAttribute('data-in-panel', 'true');
    expect(frame.style.position).toBe('fixed');
    expect(frame.style.left).toBe('56px');
    expect(frame.style.top).toBe('120px');
    expect(frame.style.width).toBe('480px');
    expect(frame.style.height).toBe('600px');

    rerender(<Stage boardOpen={false} />);
    expect(screen.queryByTestId('agent-world-object')).toBeNull();
    expect(frame.style.position).toBe('');
    expect(frame).not.toHaveAttribute('data-in-panel');
    // Opened and closed, the board was mounted once.
    expect(screen.getAllByTestId('the-board')).toHaveLength(1);
    expect(mounts.count).toBe(1);
  });
});

describe('slotFollowStyle', () => {
  it('lays an element over the rect, in the panel\'s layer by default', () => {
    expect(slotFollowStyle({ left: 1, top: 2, width: 3, height: 4 }))
      .toBe('position:fixed;z-index:8;display:flex;left:1px;top:2px;width:3px;height:4px;');
    expect(slotFollowStyle({ left: 1, top: 2, width: 3, height: 4 }, 10000))
      .toBe('position:fixed;z-index:10000;display:flex;left:1px;top:2px;width:3px;height:4px;');
  });
});

describe('regression: the board laid over the panel never covers the Brain, the composer, menus or dialogs', () => {
  it('regression: in the World panel it sits one above the World (z-index 7), under the Brain dock (17), composer (21), object picker (41) and modals (9999)', () => {
    const panelFrame = document.createElement('div');
    document.body.appendChild(panelFrame);
    const z = slotFollowZIndex(panelFrame);
    expect(z).toBe(8);
    for (const over of [16, 17, 20, 21, 22, 41, 9998, 9999]) expect(z).toBeLessThan(over);
    panelFrame.remove();
  });

  it('regression: only the panel\'s explicit Full screen (a modal dialog portalled to <body> at 9999) lifts it above that dialog', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    const fullFrame = document.createElement('div');
    dialog.appendChild(fullFrame);
    document.body.appendChild(dialog);
    expect(slotFollowZIndex(fullFrame)).toBe(10000);
    dialog.remove();
  });

  it('regression: the board frame laid over the panel takes the panel\'s layer, not 10000', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(RECT);
    render(<Stage boardOpen />);
    expect(screen.getByTestId('canvas-board-frame').style.zIndex).toBe('8');
  });
});
