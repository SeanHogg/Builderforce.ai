import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The board gives a pasted figure its own media, and later its uploaded URL, while the document is open. Neither is
 * an edit of the document: what the person has typed and not saved yet stays, and is saved with the new reference.
 */

const stream = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<object>()), apiRequestStream: stream, apiRequest: vi.fn(async () => ({ accepted: 1 })) }));

import { registerMediaBlob } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { mediaUrl } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { DocumentEditor } from './DocumentEditor';

const onCommit = vi.fn();
let made = 0;

const editor = (markdown: string) => <DocumentEditor markdown={markdown} label="Report" onCommit={onCommit} />;
const surface = () => screen.getByRole('textbox', { name: 'Report' });
const figures = () => [...surface().querySelectorAll('img')];
const figure = (name: string, url: string): string => `![${name}](${url}?docx-rel=rId1)`;

/** Media whose bytes are on this page. */
function held(): { url: string; shown: string } {
  const id = crypto.randomUUID();
  return { url: mediaUrl(id), shown: registerMediaBlob(id, new Blob([id])) };
}

/** Type a paragraph, as an edit that is not saved yet. */
function type(text: string): Text {
  const paragraph = document.createElement('p');
  const typed = document.createTextNode(text);
  paragraph.append(typed);
  surface().append(paragraph);
  fireEvent.input(surface(), { inputType: 'insertText' });
  return typed;
}

const saved = (): string => {
  fireEvent.blur(surface());
  return onCommit.mock.lastCall![0] as string;
};

beforeEach(() => {
  // jsdom mints no object URLs.
  Object.assign(URL, { createObjectURL: () => `blob:retarget/${made += 1}`, revokeObjectURL: vi.fn() });
  stream.mockImplementation(async () => ({ ok: true, blob: async () => new Blob(['figure'], { type: 'image/png' }) }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('a document whose figures moved to other media', () => {
  it('regression: text typed after the save survives the board\'s own reference, caret included, and is saved with it', () => {
    const [source, own] = [held(), held()];
    const { rerender } = render(editor(`Before\n\n${figure('Chart', source.url)}`));
    const [image] = figures();
    const typed = type('Typed since');
    document.getSelection()!.collapse(typed, 5);

    rerender(editor(`Before\n\n${figure('Chart', own.url)}`));
    expect(typed.isConnected).toBe(true);
    expect(document.getSelection()!.anchorNode).toBe(typed);
    expect(document.getSelection()!.anchorOffset).toBe(5);
    expect(figures()).toEqual([image]);
    expect(image!.getAttribute('src')).toBe(own.shown);
    expect(saved()).toBe(`Before\n\n${figure('Chart', own.url)}\n\nTyped since`);
  });

  it('regression: the pending autosave commits the typed text with the new reference', () => {
    vi.useFakeTimers();
    const [source, own] = [held(), held()];
    const { rerender } = render(editor(figure('Chart', source.url)));
    type('Typed since');
    rerender(editor(figure('Chart', own.url)));
    vi.advanceTimersByTime(5_000);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(`${figure('Chart', own.url)}\n\nTyped since`);
  });

  it('regression: typed text survives the upload that follows, and the picture stays on screen until it is read', async () => {
    const own = held();
    const upload = privateUploadUrl('7/private/media/figure.png');
    const { rerender } = render(editor(figure('Chart', own.url)));
    type('Typed since');
    rerender(editor(figure('Chart', upload)));
    expect(figures()[0]!.getAttribute('src')).toBe(own.shown);
    await waitFor(() => expect(figures()[0]!.getAttribute('src')).not.toBe(own.shown));
    expect(saved()).toBe(`${figure('Chart', upload)}\n\nTyped since`);
  });

  it('regression: figures are found by their old reference, wherever they are by now', () => {
    const [a, b, newA, newB] = [held(), held(), held(), held()];
    const added = held();
    const { rerender } = render(editor(`${figure('A', a.url)}\n\n${figure('B', b.url)}`));
    const [imageA, imageB] = figures();
    // B now stands before A, and a new figure before both.
    const pasted = document.createElement('img');
    pasted.setAttribute('alt', 'New');
    pasted.setAttribute('src', added.shown);
    imageA!.closest('p')!.before(pasted, imageB!.closest('p')!);
    fireEvent.input(surface(), { inputType: 'insertFromPaste' });

    rerender(editor(`${figure('A', newA.url)}\n\n${figure('B', newB.url)}`));
    expect(figures().map((image) => image.getAttribute('data-media-reference'))).toEqual([
      added.url, `${newB.url}?docx-rel=rId1`, `${newA.url}?docx-rel=rId1`,
    ]);
    imageB!.remove();
    expect(saved()).not.toContain(newB.url);
  });

  it('regression: an upload URL standing bare in brackets or a table ends where the media id did', () => {
    const [chart, own] = [held(), held()];
    const upload = privateUploadUrl('7/private/media/figure.png');
    const text = (url: string): string => `${figure('Chart', chart.url)}\n\nSee [${url}] or a|${url}|b`;
    const { rerender } = render(editor(text(own.url)));
    const typed = type('Typed since');
    rerender(editor(text(upload)));
    expect(typed.isConnected).toBe(true);
  });

  it('regression: a link to the media follows it too', () => {
    const [source, own] = [held(), held()];
    const { rerender } = render(editor('Before'));
    rerender(editor(`[Open](${source.url})`));
    const link = document.createElement('a');
    link.setAttribute('href', source.url);
    link.textContent = 'Again';
    surface().append(link);
    rerender(editor(`[Open](${own.url})`));
    expect(link.isConnected).toBe(true);
    expect(link.getAttribute('href')).toBe(own.url);
  });

  it('writes the document again when one reference became two different ones', () => {
    const [source, first, second] = [held(), held(), held()];
    const { rerender } = render(editor(`${figure('A', source.url)}\n\n${figure('B', source.url)}`));
    const [before] = figures();
    rerender(editor(`${figure('A', first.url)}\n\n${figure('B', second.url)}`));
    expect(before!.isConnected).toBe(false);
    expect(figures().map((image) => image.getAttribute('src'))).toEqual([first.shown, second.shown]);
  });

  it('saves nothing when only the references moved', () => {
    const [source, own] = [held(), held()];
    const { rerender } = render(editor(figure('Chart', source.url)));
    rerender(editor(figure('Chart', own.url)));
    fireEvent.blur(surface());
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('still shows a document somebody else rewrote', () => {
    const [source, own] = [held(), held()];
    const { rerender } = render(editor(`Before ${figure('Chart', source.url)}`));
    rerender(editor(`After ${figure('Chart', own.url)}`));
    expect(surface().textContent).toContain('After');
    expect(figures()[0]!.getAttribute('src')).toBe(own.shown);
  });
});
