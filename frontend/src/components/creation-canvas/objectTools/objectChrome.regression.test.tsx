import { fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '@/i18n/messages/en.json';
import type { CreationFlowNode } from '../CreationNode';
import type { CardHandlers } from '../creationNodeProps';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useObjectChrome } from './useObjectChrome';

vi.unmock('next-intl');

/*
 * An object whose surface opens in the World's panel (a calendar, a website, a document) draws no card, so what a card carries was
 * out of reach: a reader had no details, no copy to take away and no voice; an editor had no messages, no next step and no density.
 */
const markdown = 'The launch is planned for spring, and every team has agreed on the day it starts.';
const page = (data: Record<string, unknown> = {}) => ({ id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'Plan', markdown, ...data } }) as unknown as CreationFlowNode;
const names = () => screen.getAllByRole('button').map((button) => button.getAttribute('data-iconbar-item'));

const reader = { onOpenDetails: vi.fn(), onOpenPanel: vi.fn(), onExport: vi.fn(), onOpenSurface: vi.fn() } satisfies CardHandlers;
const editor = { ...reader, onEditData: vi.fn(), onDeleteNode: vi.fn(), onInsertFrom: vi.fn() } satisfies CardHandlers;
const renderThreeDCard = vi.fn((node: CreationFlowNode, own?: Partial<CardHandlers>) => <button type="button" onClick={() => own?.onOpenSurface?.(node.id, 'page')}>{`card of ${node.data.title}`}</button>);

function Panel({ node, folds }: { node: CreationFlowNode | null; folds: boolean }) {
  const { tools, face } = useObjectChrome(node, { folds });
  return <>{tools}{face ?? <p>the surface</p>}</>;
}
function open(cardHandlers: CardHandlers, node: CreationFlowNode, folds = true) {
  const tree = (shown: CreationFlowNode | null) => <NextIntlClientProvider locale="en" messages={en}>
    <CanvasTestValues actions={{ view: { cardHandlers, renderThreeDCard } } as never}><Panel node={shown} folds={folds} /></CanvasTestValues>
  </NextIntlClientProvider>;
  const { rerender } = render(tree(node));
  return (next: CreationFlowNode | null) => rerender(tree(next));
}

beforeEach(() => { vi.stubGlobal('speechSynthesis', { cancel: vi.fn(), speak: vi.fn() }); });
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe('what an object opened as its surface carries', () => {
  it('regression: a reader gets its details, a copy and a voice, and nothing that changes it', () => {
    open(reader, page());
    expect(names()).toEqual(['details', 'export', 'read']);
    fireEvent.click(screen.getByTestId('canvas-node-more-n1'));
    expect(reader.onOpenDetails).toHaveBeenCalledWith('n1');
    fireEvent.click(screen.getByTestId('canvas-node-export-n1'));
    fireEvent.click(screen.getByRole('button', { name: /Markdown/ }));
    expect(reader.onExport).toHaveBeenCalledWith('n1', 'markdown');
  });

  it('regression: Export says whether its choices are open, closed included; a tool that opens nothing here says neither', () => {
    open(reader, page());
    const tool = screen.getByTestId('canvas-node-export-n1');
    expect(tool).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(tool);
    expect(screen.getByTestId('canvas-node-export-n1')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('canvas-node-read-n1')).not.toHaveAttribute('aria-expanded');
  });

  it('regression: an editor gets the message count, the next step and less of it, each through the card\'s own callbacks', () => {
    open(editor, page({ messages: [{ id: 'm', severity: 'warning', text: 'No owner' }] }));
    expect(names()).toEqual(['messages', 'details', 'export', 'read', 'insert', 'density']);
    expect(screen.getByTestId('canvas-node-messages-n1')).toHaveTextContent('1');
    fireEvent.click(screen.getByTestId('canvas-node-messages-n1'));
    expect(editor.onOpenPanel).toHaveBeenCalledWith('n1', 'messages', expect.anything());
    fireEvent.click(screen.getByTestId('canvas-node-insert-n1'));
    expect(editor.onInsertFrom).toHaveBeenCalledWith('n1', expect.anything());
  });

  it('regression: less of it is its card, which brings the surface back, and it opens at full size the next time', () => {
    const show = open(editor, page({ density: 'preview' }));
    expect(screen.getByText('the surface')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('canvas-node-density-n1'));
    expect(editor.onEditData).toHaveBeenCalledWith('n1', { density: 'preview' });
    expect(screen.queryByText('the surface')).toBeNull();
    expect(screen.queryByTestId('canvas-object-tools-n1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'card of Plan' }));
    expect(screen.getByText('the surface')).toBeInTheDocument();
    expect(editor.onOpenSurface).toHaveBeenCalledWith('n1', 'page');
    fireEvent.click(screen.getByTestId('canvas-node-density-n1'));
    show(null);
    show(page({ density: 'preview' }));
    expect(screen.getByText('the surface')).toBeInTheDocument();
  });

  it('regression: once the object is at full size again, a density somebody else sets leaves the open surface alone', () => {
    const show = open(editor, page());
    fireEvent.click(screen.getByTestId('canvas-node-density-n1'));
    // The write has not come back yet: still the surface, and the choice still stands.
    expect(screen.getByText('the surface')).toBeInTheDocument();
    show(page({ density: 'preview' }));
    expect(screen.queryByText('the surface')).toBeNull();
    show(page({ density: 'expanded' }));
    expect(screen.getByText('the surface')).toBeInTheDocument();
    show(page({ density: 'minimized' }));
    expect(screen.getByText('the surface')).toBeInTheDocument();
  });

  it('regression: another object opened in its place is not being read aloud and has no export row open', () => {
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    const show = open(reader, page());
    const quiet = screen.getByTestId('canvas-node-read-n1').title;
    fireEvent.click(screen.getByTestId('canvas-node-export-n1'));
    fireEvent.click(screen.getByTestId('canvas-node-read-n1'));
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('canvas-node-read-n1').title).not.toBe(quiet);
    const silenced = vi.mocked(window.speechSynthesis.cancel).mock.calls.length;
    show({ ...page(), id: 'n2' });
    expect(window.speechSynthesis.cancel).toHaveBeenCalledTimes(silenced + 1);
    expect(screen.getByTestId('canvas-node-read-n2').title).toBe(quiet);
    expect(screen.queryByRole('button', { name: /Markdown/ })).toBeNull();
  });

  it('regression: a removal waiting for an answer is asked here, and only a person who can edit may answer', () => {
    const asked = page({ pendingRemoval: { by: 'content', name: 'Content agent', at: '2026-12-13T00:00:00.000Z' } });
    open(reader, asked);
    expect(screen.getByText('Content agent wants to remove this')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Keep Plan in the session' })).toBeNull();
    open(editor, asked);
    fireEvent.click(screen.getByRole('button', { name: 'Keep Plan in the session' }));
    expect(editor.onEditData).toHaveBeenCalledWith('n1', { pendingRemoval: undefined });
  });

  it('a page that is kept running offers no density', () => {
    open(editor, page(), false);
    expect(names()).not.toContain('density');
  });
});
