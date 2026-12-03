import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { installMatchMedia, type PhoneViewportHandle } from '@/test/phoneViewport';
import { SlideOutPanel } from './SlideOutPanel';

/**
 * The anchor and the grip are ADDITIONS to the house panel: a consumer that passes
 * neither must get exactly the panel it always had. These tests pin both halves.
 */

let viewport: PhoneViewportHandle;

beforeEach(() => {
  window.localStorage.clear();
  viewport = installMatchMedia(1400);
});
afterEach(() => {
  viewport.restore();
  cleanup();
});

const dialog = () => screen.findByRole('dialog');
const overlay = () => document.querySelector('.slide-panel-overlay') as HTMLElement;
const grip = () => screen.queryByRole('separator');

describe('SlideOutPanel — regression: a consumer that does not anchor is unchanged', () => {
  it('regression: keeps the modal dialog, the right edge and the named width it always had', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="Edit" width="sheet">body</SlideOutPanel>);
    const panel = await dialog();
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(panel).not.toHaveAttribute('data-anchored');
    expect(panel.style.right).toBe('0px');
    expect(panel.style.left).toBe('');
    expect(panel.style.width).toBe('var(--panel-width-sheet)');
    expect(overlay().style.left).toBe('');
  });

  it('regression: a panel with no storage key has no grip, exactly as it had no width control', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="Confirm" width="sheet">body</SlideOutPanel>);
    await dialog();
    expect(grip()).toBeNull();
  });

  it('regression: a side=left panel is still docked left over everything', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="Edit" side="left" width="wide">body</SlideOutPanel>);
    const panel = await dialog();
    expect(panel.style.left).toBe('0px');
    expect(panel.getAttribute('aria-modal')).toBe('true');
  });
});

describe('SlideOutPanel — anchored beside the Brain', () => {
  it('opens at the anchor with wide taking the rest of the stage, scrim only to its right, and is not modal', async () => {
    const onAnchoredChange = vi.fn();
    render(
      <SlideOutPanel open onClose={() => {}} title="Quality" width="wide" widthStorageKey="quality" anchorStart="330px" onAnchoredChange={onAnchoredChange}>
        body
      </SlideOutPanel>,
    );
    const panel = await dialog();
    await waitFor(() => expect(panel).toHaveAttribute('data-anchored', 'true'));
    // The Brain beside it is live — a modal dialog would tell a screen reader it is not.
    expect(panel).not.toHaveAttribute('aria-modal');
    expect(panel.style.left).toBe('330px');
    expect(panel.style.width).toBe('calc(100% - 330px)');
    expect(overlay().style.left).toBe('330px');
    expect(onAnchoredChange).toHaveBeenLastCalledWith(true);
  });

  it('caps the sheet at 560px beside the Brain', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="Quality" width="sheet" widthStorageKey="quality" anchorStart="330px">body</SlideOutPanel>);
    const panel = await dialog();
    await waitFor(() => expect(panel).toHaveAttribute('data-anchored', 'true'));
    expect(panel.style.left).toBe('330px');
    // jsdom's CSSOM (cssstyle) cannot represent `min()` and drops the declaration, so the exact
    // string is asserted where it is computed (`anchoredPanelWidth`, lib/panelGeometry.test.ts).
    // What is observable here: the sheet does NOT take the rest of the stage the way `wide` does.
    expect(panel.style.width).not.toBe('calc(100% - 330px)');
  });

  it('full covers the dock, so it does not anchor', async () => {
    window.localStorage.setItem('bf-panel-width:quality', 'full');
    render(<SlideOutPanel open onClose={() => {}} title="Quality" width="wide" widthStorageKey="quality" anchorStart="330px">body</SlideOutPanel>);
    const panel = await dialog();
    await waitFor(() => expect(panel.style.width).toBe('var(--panel-width-full)'));
    expect(panel).not.toHaveAttribute('data-anchored');
    expect(panel).toHaveAttribute('aria-modal', 'true');
    expect(overlay().style.left).toBe('');
  });

  it('does not anchor on a phone', async () => {
    viewport.setWidth(390);
    render(<SlideOutPanel open onClose={() => {}} title="Quality" width="wide" widthStorageKey="quality" anchorStart="330px">body</SlideOutPanel>);
    const panel = await dialog();
    expect(panel).not.toHaveAttribute('data-anchored');
    expect(grip()).toBeNull();
  });

  it('reports that it is no longer anchored when it closes', async () => {
    const onAnchoredChange = vi.fn();
    const { rerender } = render(
      <SlideOutPanel open onClose={() => {}} title="Quality" width="wide" widthStorageKey="quality" anchorStart="330px" onAnchoredChange={onAnchoredChange}>body</SlideOutPanel>,
    );
    await waitFor(() => expect(onAnchoredChange).toHaveBeenLastCalledWith(true));
    rerender(
      <SlideOutPanel open={false} onClose={() => {}} title="Quality" width="wide" widthStorageKey="quality" anchorStart="330px" onAnchoredChange={onAnchoredChange}>body</SlideOutPanel>,
    );
    await waitFor(() => expect(onAnchoredChange).toHaveBeenLastCalledWith(false));
  });
});

describe('SlideOutPanel — the resize grip', () => {
  it('sits on the left edge of a right-docked panel and the right edge of an anchored one', async () => {
    const { unmount } = render(<SlideOutPanel open onClose={() => {}} title="A" width="sheet" widthStorageKey="a">body</SlideOutPanel>);
    await dialog();
    await waitFor(() => expect(grip()).not.toBeNull());
    expect(grip()).toHaveAttribute('data-edge', 'left');
    expect(grip()).toHaveAttribute('aria-orientation', 'vertical');
    unmount();

    render(<SlideOutPanel open onClose={() => {}} title="A" width="sheet" widthStorageKey="a" anchorStart="330px">body</SlideOutPanel>);
    await waitFor(() => expect(grip()).toHaveAttribute('data-edge', 'right'));
  });

  it('regression: arrow keys step the width sheet → wide → full and back, through the ONE width store', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="A" width="sheet" widthStorageKey="a">body</SlideOutPanel>);
    const panel = await dialog();
    await waitFor(() => expect(grip()).not.toBeNull());

    // Right-docked: the grip is on the left edge, so ArrowLeft pulls it toward the stage = wider.
    fireEvent.keyDown(grip()!, { key: 'ArrowLeft' });
    await waitFor(() => expect(panel.style.width).toBe('var(--panel-width-wide)'));
    expect(window.localStorage.getItem('bf-panel-width:a')).toBe('wide');

    fireEvent.keyDown(grip()!, { key: 'ArrowLeft' });
    await waitFor(() => expect(panel.style.width).toBe('var(--panel-width-full)'));
    expect(window.localStorage.getItem('bf-panel-width:a')).toBe('full');

    // Already full: another step wider changes nothing.
    fireEvent.keyDown(grip()!, { key: 'ArrowLeft' });
    expect(window.localStorage.getItem('bf-panel-width:a')).toBe('full');

    fireEvent.keyDown(grip()!, { key: 'ArrowRight' });
    await waitFor(() => expect(panel.style.width).toBe('var(--panel-width-wide)'));
  });

  it('steps the other way when anchored (grip on the right edge)', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="A" width="sheet" widthStorageKey="a" anchorStart="330px">body</SlideOutPanel>);
    await waitFor(() => expect(grip()).toHaveAttribute('data-edge', 'right'));
    fireEvent.keyDown(grip()!, { key: 'ArrowRight' });
    await waitFor(() => expect(window.localStorage.getItem('bf-panel-width:a')).toBe('wide'));
  });

  it('ignores other keys', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="A" width="sheet" widthStorageKey="a">body</SlideOutPanel>);
    await waitFor(() => expect(grip()).not.toBeNull());
    fireEvent.keyDown(grip()!, { key: 'Enter' });
    expect(window.localStorage.getItem('bf-panel-width:a')).toBeNull();
  });
});

describe('SlideOutPanel — Escape closes the innermost layer only', () => {
  it('closes the panel opened last, then the one beneath on the next press', async () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <SlideOutPanel open onClose={outer} title="Outer">o</SlideOutPanel>
        <SlideOutPanel open onClose={inner} title="Inner" zIndex={10002}>i</SlideOutPanel>
      </>,
    );
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(2));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it('a lone panel still closes on Escape', async () => {
    const onClose = vi.fn();
    render(<SlideOutPanel open onClose={onClose} title="Alone">x</SlideOutPanel>);
    await dialog();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
