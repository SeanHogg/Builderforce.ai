import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The document editor's figures: an upload is private, so a bare `<img>` was a broken picture on a device with no
 * copy of it. What the editor shows is a temporary object URL, and that URL must never be saved.
 */

const stream = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', async (importOriginal) => ({ ...(await importOriginal<object>()), apiRequestStream: stream, apiRequest: report }));

import { registerMediaBlob } from '@/domains/canvas/infrastructure/localFirst/boardMediaUrls';
import { privateUploadUrl } from '@/lib/canvasMediaStore';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { DocumentBody } from './bodies/DocumentBody';
import { DocumentEditor } from './DocumentEditor';
import type { CreationNodeData } from './types';

const UPLOAD = `${privateUploadUrl('7/private/media/figure.png')}?docx-rel=rId1`;
const FIGURE = `![Figure](${UPLOAD})`;
const revoked = vi.fn();
const onCommit = vi.fn();
/** Counted across tests: the page remembers what each URL stood for. */
let made = 0;

const editor = (markdown: string) => <DocumentEditor markdown={markdown} label="Report" onCommit={onCommit} />;
const surface = () => screen.getByRole('textbox', { name: 'Report' });
const figure = () => surface().querySelector('img')!;
const shown = () => waitFor(() => expect(figure().getAttribute('src')).toMatch(/^blob:/));
const answer = { ok: true, blob: async () => new Blob(['figure'], { type: 'image/png' }) };

function picture(src: string): HTMLImageElement {
  const image = document.createElement('img');
  image.setAttribute('src', src);
  return image;
}

/** Put a node on the surface the way the browser does, and announce it as `inputType`. */
function bring(node: Node, inputType: string): void {
  surface().append(node);
  fireEvent.input(surface(), { inputType });
}

/** Type a paragraph and leave the document, which saves it. */
function editAndLeave(): string {
  const paragraph = document.createElement('p');
  paragraph.textContent = 'Edited';
  surface().append(paragraph);
  fireEvent.blur(surface());
  return onCommit.mock.lastCall![0] as string;
}

beforeEach(() => {
  // jsdom mints no object URLs.
  Object.assign(URL, { createObjectURL: () => `blob:editor/${made += 1}`, revokeObjectURL: revoked });
  stream.mockImplementation(async () => answer);
  report.mockResolvedValue({ accepted: 1 });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('figures in the document editor', () => {
  it('regression: an uploaded figure is read with the workspace token, and its stored URL is what is saved', async () => {
    const { unmount } = render(editor(FIGURE));
    expect(figure().hasAttribute('src')).toBe(false);
    await shown();
    expect(stream).toHaveBeenCalledWith('/api/brain/uploads/7/private/media/figure.png');
    const temporary = figure().getAttribute('src');

    expect(editAndLeave()).toBe(`${FIGURE}\n\nEdited`);
    unmount();
    expect(revoked).toHaveBeenCalledWith(temporary);
  });

  it('keeps the stored URL when the document is saved before its figure arrives, or the figure is refused', async () => {
    stream.mockResolvedValue({ ok: false, status: 404 });
    render(editor(FIGURE));
    expect(editAndLeave()).toBe(`${FIGURE}\n\nEdited`);
    await waitFor(() => expect(stream).toHaveBeenCalled());
    expect(figure().hasAttribute('src')).toBe(false);
  });

  it('asks for a refused figure once, not on every save', async () => {
    stream.mockResolvedValue({ ok: false, status: 404 });
    render(editor(FIGURE));
    await waitFor(() => expect(stream).toHaveBeenCalled());
    editAndLeave();
    editAndLeave();
    expect(stream).toHaveBeenCalledTimes(1);
  });

  /** Let a settled answer reach the editor. */
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 0); });

  it.each([408, 429])('regression: asks again at the next save after a %i answer', async (status) => {
    stream.mockResolvedValue({ ok: false, status });
    render(editor(FIGURE));
    await settle();
    stream.mockImplementation(async () => answer);
    editAndLeave();
    await shown();
    expect(stream).toHaveBeenCalledTimes(2);
  });

  it.each([403, 404])('never asks again after a %i answer, however long it waits', async (status) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      stream.mockResolvedValue({ ok: false, status });
      render(editor(FIGURE));
      await settle();
      editAndLeave();
      clock.mockReturnValue(1_000_000 + 60 * 60_000);
      editAndLeave();
      expect(stream).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it.each([
    ['no answer', () => Promise.reject(new ApiTransportError('unreachable', UPLOAD, 'GET'))],
    ['a server error', () => Promise.resolve({ ok: false, status: 503 })],
    ['a dropped download', () => Promise.resolve({ ok: true, blob: () => Promise.reject(new TypeError('network error')) })],
  ])('asks again after %s at the next save, then waits longer each time', async (_name, fail) => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      stream.mockImplementation(fail);
      render(editor(FIGURE));
      await settle();
      editAndLeave();
      expect(stream).toHaveBeenCalledTimes(2);
      await settle();
      for (let save = 0; save < 5; save += 1) editAndLeave();
      expect(stream).toHaveBeenCalledTimes(2);

      clock.mockReturnValue(1_005_000);
      editAndLeave();
      expect(stream).toHaveBeenCalledTimes(3);
      await settle();
      clock.mockReturnValue(1_010_000);
      editAndLeave();
      expect(stream).toHaveBeenCalledTimes(3);

      stream.mockImplementation(async () => answer);
      clock.mockReturnValue(1_015_000);
      expect(editAndLeave()).toContain(FIGURE);
      await settle();
      expect(figure().getAttribute('src')).toMatch(/^blob:/);
    } finally {
      clock.mockRestore();
    }
  });

  it('reports an upload URL that is rejected before any request', async () => {
    render(editor(`![Figure](${privateUploadUrl('7/figure.png')}/../other.png)`));
    await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(stream).not.toHaveBeenCalled();
  });

  it('regression: a figure copied from the read-only view is saved after that view has closed', async () => {
    const view = render(<DocumentBody id="document" data={{ kind: 'document', title: 'Report', markdown: FIGURE } as CreationNodeData} />);
    await waitFor(() => expect(screen.getByRole('img', { name: 'Figure' }).getAttribute('src')).toMatch(/^blob:/));
    const copied = screen.getByRole('img', { name: 'Figure' }).getAttribute('src')!;
    view.unmount();

    render(editor('Before'));
    bring(picture(copied), 'insertFromPaste');
    await waitFor(() => expect(figure().getAttribute('src')).not.toBe(copied));
    await shown();
    expect(editAndLeave()).toBe(`Before\n\n![](${UPLOAD})\n\nEdited`);
    expect(report).not.toHaveBeenCalled();
  });

  it('never saves a temporary URL, and reports one that names no stored file once', async () => {
    const held = registerMediaBlob('held-figure', new Blob(['held']));
    render(editor(FIGURE));
    await shown();
    for (const src of [figure().getAttribute('src')!, held, 'blob:another-page/1']) surface().append(picture(src));
    const saved = editAndLeave();
    expect(saved).not.toContain('blob:');
    expect(saved.split(UPLOAD)).toHaveLength(3);
    expect(saved).toContain('](media:held-figure)');
    editAndLeave();
    await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
  });

  it('regression: a figure deleted while it was loading is shown when the deletion is undone', async () => {
    let arrive = (_response: typeof answer): void => undefined;
    stream.mockImplementation(() => new Promise((resolve) => { arrive = resolve; }));
    render(editor(FIGURE));
    const deleted = figure();
    deleted.remove();
    const before = made;
    arrive(answer);
    await waitFor(() => expect(made).toBeGreaterThan(before));
    expect(deleted.hasAttribute('src')).toBe(false);
    bring(deleted, 'historyUndo');
    await shown();
  });

  it('regression: a figure pasted from another editor outlives that editor', async () => {
    const other = render(editor(FIGURE));
    await shown();
    const pasted = figure().cloneNode(true) as HTMLImageElement;
    const theirs = pasted.getAttribute('src');
    other.unmount();
    render(editor('Before'));
    bring(pasted, 'insertFromPaste');
    await waitFor(() => expect(figure().getAttribute('src')).not.toBe(theirs));
    expect(revoked).not.toHaveBeenCalledWith(figure().getAttribute('src'));
  });

  it('loads a pasted upload URL', async () => {
    render(editor('Before'));
    bring(picture(UPLOAD), 'insertFromPaste');
    await shown();
    expect(editAndLeave()).toContain(`![](${UPLOAD})`);
  });

  it('leaves a loaded figure untouched when the document is saved', async () => {
    render(editor(FIGURE));
    await shown();
    const loaded = figure();
    const set = vi.spyOn(loaded, 'setAttribute');
    editAndLeave();
    expect(figure()).toBe(loaded);
    expect(set).not.toHaveBeenCalled();
  });

  it('does not fetch a figure again when the document is rewritten around it', async () => {
    const { rerender } = render(editor(FIGURE));
    await shown();
    rerender(editor(`Revised\n\n${FIGURE}`));
    expect(figure().getAttribute('src')).toMatch(/^blob:/);
    expect(stream).toHaveBeenCalledTimes(1);
  });

  it('shows the figure after a strict-mode remount released the first one', async () => {
    render(<StrictMode>{editor(FIGURE)}</StrictMode>);
    await shown();
    expect(revoked).not.toHaveBeenCalledWith(figure().getAttribute('src'));
  });

  it('leaves a public picture as it is', () => {
    render(editor('![Logo](https://example.com/logo.png)'));
    expect(figure().getAttribute('src')).toBe('https://example.com/logo.png');
    expect(stream).not.toHaveBeenCalled();
  });
});
