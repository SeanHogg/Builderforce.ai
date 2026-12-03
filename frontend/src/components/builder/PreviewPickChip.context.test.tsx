import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { clearPreviewPicks, setPreviewPick, type PreviewPick } from '@/lib/workspace/previewPick';
import { PreviewPickChips } from './PreviewPickChip';

/**
 * The "Ask the Brain" chip — a row handed to the ONE composer (`lib/brain/useAskBrain`)
 * rides the same pick seam as a clicked preview element, and brings its prompt along.
 */

const ask = (label: string): PreviewPick => ({
  owner: 'surface:ask-brain',
  appName: null,
  anchor: { kind: 'context', label },
});

afterEach(() => {
  cleanup();
  clearPreviewPicks();
});

function Composer() {
  return (
    <form>
      <PreviewPickChips />
      <textarea aria-label="prompt" />
    </form>
  );
}

describe('PreviewPickChips — a context pick', () => {
  it('draws a chip carrying the row\'s name', () => {
    render(<Composer />);
    act(() => setPreviewPick(ask('TypeError in Menu')));
    expect(screen.getByTestId('preview-pick-chip')).toHaveAttribute('data-anchor', 'context');
    expect(screen.getByTestId('preview-pick-chip')).toHaveTextContent('TypeError in Menu');
  });

  it('regression: the chip row does not write into the box or take focus — the seed channel does', () => {
    render(<Composer />);
    const box = screen.getByLabelText('prompt') as HTMLTextAreaElement;
    act(() => setPreviewPick(ask('Row')));
    expect(box.value).toBe('');
    expect(document.activeElement).not.toBe(box);
  });

  it('an element pick (not a context one) still puts the caret in this composer', () => {
    render(<Composer />);
    const box = screen.getByLabelText('prompt') as HTMLTextAreaElement;
    act(() => setPreviewPick({
      owner: 'workspace:x',
      appName: null,
      anchor: { kind: 'selector', selector: '#a', label: 'A', pagePath: '/' },
    }));
    expect(document.activeElement).toBe(box);
  });

  it('does not focus a composer inside an inert (kept) board', () => {
    render(<div {...{ inert: '' }}><Composer /></div>);
    const box = screen.getByLabelText('prompt') as HTMLTextAreaElement;
    act(() => setPreviewPick({
      owner: 'workspace:x',
      appName: null,
      anchor: { kind: 'selector', selector: '#a', label: 'A', pagePath: '/' },
    }));
    expect(document.activeElement).not.toBe(box);
  });
});
