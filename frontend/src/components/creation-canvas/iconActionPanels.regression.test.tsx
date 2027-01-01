import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Every action panel on a canvas object is icons, and the item that is on is icon + text (user, 2026-12-31).
 * A name is never lost: an item with its text hidden still has an accessible name and a tooltip.
 */

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const pending = vi.hoisted(() => () => new Promise<never>(() => {}));
vi.mock('@/lib/loadAuthedImage', () => ({ loadAuthedImage: pending }));
vi.mock('@/lib/resumeImportApi', () => ({ importResumeSource: vi.fn() }));
vi.mock('@/lib/socialApi', () => ({ socialApi: new Proxy({}, { get: () => pending }) }));
vi.mock('@/lib/ads/useAdAccounts', () => ({ useAdAccounts: () => ({ ready: [], loading: false }) }));
vi.mock('./ads/AdAccountsTab', () => ({ AdAccountsTab: () => null }));
vi.mock('./ads/AdCampaignsTab', () => ({ AdCampaignsTab: () => <p>campaigns open</p> }));
vi.mock('./ads/AdInsightsTab', () => ({ AdInsightsTab: () => null }));

import { createResumeFamily, deriveResume, resumeNodePatch, updateResumeFamilySettings, type CanvasResumeFamily } from '@/lib/canvasResume';
import { importResumeSource } from '@/lib/resumeImportApi';
import { DataGridBody } from './bodies/DataGridBody';
import { CreationNodeActionsContext } from './bodies/nodeActions';
import { CanvasAdsPanel } from './CanvasAdsPanel';
import { CanvasResumeEditor } from './CanvasResumeEditor';
import { CanvasSocialPanel } from './CanvasSocialPanel';
import { NO_MARKS } from './documentCommands';
import { DocumentToolbar, type DocumentToolbarProps } from './DocumentToolbar';
import { defaultImageEdit, rotateImage } from '@/lib/creation/image/imageEdit';
import type { PodcastSegment } from '@/lib/creation/podcast/podcastEpisode';
import { ImageAnnotateTools } from './image/ImageAnnotateTools';
import { ImageEditorBody } from './image/ImageEditorBody';
import { ImageEditorControls } from './image/ImageEditorControls';
import { PhaseStepper } from './phase/PhaseStepper';
import { ALL_SIGNALS, renderWithPhase } from './phase/testPhaseProvider';
import { PodcastEditorBody } from './podcast/PodcastEditorBody';
import { PodcastSegmentList } from './podcast/PodcastSegmentList';
import type { CreationNodeData } from './types';

/** Icon + text when `text`, otherwise the icon alone, still named and with a tooltip. */
function expectItem(item: HTMLElement, text: boolean): void {
  expect(item.querySelector('svg')).not.toBeNull();
  expect(item.getAttribute('data-shown')).toBe(text ? 'true' : null);
  expect(item).toHaveAccessibleName();
  expect(item.getAttribute('title')).toBeTruthy();
}

const tab = (name: string) => screen.getByRole('tab', { name });
const button = (name: string) => screen.getByRole('button', { name });
const onBoard = (body: ReactElement, edit = vi.fn()) => {
  render(<CreationNodeActionsContext.Provider value={{ edit }}>{body}</CreationNodeActionsContext.Provider>);
  return edit;
};

afterEach(() => vi.restoreAllMocks());

describe('the document toolbar', () => {
  const show = (props: Partial<DocumentToolbarProps> = {}) => {
    const spies = { onCommand: vi.fn(), onToggleCode: vi.fn(), onMarks: vi.fn(), onInsert: vi.fn(), onInsertTable: vi.fn() };
    render(<DocumentToolbar marks={NO_MARKS} inserting={null} {...spies} {...props} />);
    return spies;
  };

  it('regression: shows the text of every mark that is on, and the icon alone for the rest', () => {
    show({ marks: { ...NO_MARKS, inline: ['bold', 'italic'], align: 'center' } });
    for (const name of ['Bold', 'Italic', 'Align center']) {
      expectItem(button(name), true);
      expect(button(name)).toHaveAttribute('aria-pressed', 'true');
    }
    for (const name of ['Underline', 'Inline code', 'Align left', 'Bulleted list']) {
      expectItem(button(name), false);
      expect(button(name)).toHaveAttribute('aria-pressed', 'false');
    }
    expectItem(button('Undo'), false);
  });

  it('regression: runs the browser command behind each icon, once, and keeps the selection in the document', () => {
    const { onCommand, onInsert, onInsertTable } = show();
    fireEvent.click(button('Strikethrough'));
    fireEvent.click(button('Align right'));
    fireEvent.click(button('Insert picture'));
    fireEvent.click(button('Insert table'));
    expect(onCommand.mock.calls).toEqual([['strikeThrough'], ['justifyRight']]);
    expect(onInsert.mock.calls).toEqual([['image']]);
    expect(onInsertTable).toHaveBeenCalledOnce();
    // `fireEvent` answers false when the press was held back from taking focus.
    expect(fireEvent.mouseDown(button('Bold'))).toBe(false);
  });

  it('regression: indents only inside a list', () => {
    const { onCommand } = show();
    expect(button('Increase indent')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button('Increase indent'));
    expect(onCommand).not.toHaveBeenCalled();
  });
});

describe('the cards', () => {
  const workbook = {
    kind: 'spreadsheet', title: 'Pricing', activeSheet: 'Plans', columns: ['Plan'], rows: [{ Plan: 'Pro' }],
    sheets: [{ name: 'Plans', columns: ['Plan'], rows: [{ Plan: 'Pro' }] }, { name: 'Costs', columns: ['Cost'], rows: [{ Cost: '9' }] }],
  } as unknown as CreationNodeData;

  it('regression: a workbook names every sheet, and an arrow key moves between them without writing the object', () => {
    const edit = onBoard(<DataGridBody id="g1" data={workbook} />);
    expectItem(tab('Plans'), true);
    expectItem(tab('Costs'), true);
    tab('Plans').focus();
    fireEvent.keyDown(tab('Plans'), { key: 'ArrowRight' });
    expect(tab('Costs')).toHaveFocus();
    expect(edit).not.toHaveBeenCalled();
    fireEvent.click(tab('Costs'));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({ activeSheet: 'Costs', columns: ['Cost'] }));
  });

  it('regression: adding to a table is an icon that keeps its name', () => {
    onBoard(<DataGridBody id="g1" data={workbook} />);
    const actions = within(screen.getByRole('toolbar', { name: 'Add to the table' }));
    expectItem(actions.getByRole('button', { name: '+ Row' }), false);
    expectItem(actions.getByRole('button', { name: '+ Column' }), false);
  });

  it('regression: an empty image card says what its one icon does, and that opens the file picker', () => {
    const open = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    onBoard(<ImageEditorBody id="i1" data={{ kind: 'image', title: 'Hero' } as CreationNodeData} />);
    expectItem(button('Import image'), true);
    fireEvent.click(button('Import image'));
    expect(open).toHaveBeenCalledOnce();
  });

  it('regression: the image editor shows the name of the mode it is in', () => {
    onBoard(<ImageEditorBody id="i1" data={{ kind: 'image', title: 'Hero', outputUrl: 'https://cdn.example/hero.png' } as CreationNodeData} />);
    expectItem(tab('Adjust'), true);
    expectItem(tab('Annotate'), false);
    fireEvent.click(tab('Annotate'));
    expectItem(tab('Annotate'), true);
    expectItem(button('Replace image'), false);
  });

  it('regression: the podcast editor is icons, and the open section shows its name', () => {
    const open = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    onBoard(<PodcastEditorBody id="p1" data={{ kind: 'podcast', title: 'Episode' } as CreationNodeData} />);
    expectItem(button('Play'), false);
    expect(button('Play')).toHaveAttribute('aria-disabled', 'true');
    expectItem(tab('Segments'), true);
    expectItem(tab('Details and feed'), false);
    expectItem(button('Export RSS feed'), false);
    fireEvent.click(button('Add audio'));
    expect(open).toHaveBeenCalledOnce();
  });
});

describe('inside the image and podcast editors', () => {
  it('regression: turning and mirroring an image are icons, a mirror that is on shows its name, and each press edits once', () => {
    const onChange = vi.fn();
    const edit = { ...defaultImageEdit(), flipX: true };
    render(<ImageEditorControls edit={edit} onChange={onChange} />);
    // An action that is on shows its text by being the selected one (`iconBar.css`).
    expect(button('Flip horizontal')).toHaveAttribute('data-selected', 'true');
    expect(button('Flip horizontal')).toHaveAttribute('aria-pressed', 'true');
    for (const name of ['Rotate left', 'Rotate right', 'Flip vertical']) expectItem(button(name), false);
    fireEvent.click(button('Rotate left'));
    expect(onChange.mock.calls).toEqual([[rotateImage(edit, -1)]]);
  });

  it('regression: the words of a text mark are added by the icon or by Enter, never when empty', () => {
    const onCommitText = vi.fn();
    const onCancelText = vi.fn();
    render(<ImageAnnotateTools pen={{ tool: 'text', color: '#ff0000', width: 3 }} onChoose={vi.fn()} canUndo={false} onUndo={vi.fn()} textPending onCommitText={onCommitText} onCancelText={onCancelText} />);
    expectItem(button('Undo mark'), false);
    expect(button('Undo mark')).toHaveAttribute('aria-disabled', 'true');
    expectItem(button('Add'), false);
    fireEvent.click(button('Add'));
    expect(onCommitText).not.toHaveBeenCalled();
    const words = screen.getByRole('textbox', { name: 'Annotation text' });
    fireEvent.change(words, { target: { value: 'Here' } });
    fireEvent.click(button('Add'));
    fireEvent.change(words, { target: { value: 'There' } });
    fireEvent.submit(words.closest('form')!);
    expect(onCommitText.mock.calls).toEqual([['Here'], ['There']]);
    fireEvent.click(button('Cancel'));
    expect(onCancelText).toHaveBeenCalledOnce();
  });

  it('regression: a podcast segment plays, moves and goes by icon, and its actions say whose they are', () => {
    const spies = { onPlay: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onTrim: vi.fn(), onRename: vi.fn(), onChapter: vi.fn() };
    const segment = (id: string, label: string) => ({ clip: { id, sourceId: id, track: 'voiceover', startSeconds: 0, durationSeconds: 5, trimStartSeconds: 0, volume: 1, label }, source: null }) as PodcastSegment;
    render(<PodcastSegmentList segments={[segment('a', 'Intro'), segment('b', 'Outro')]} editable playingClipId={null} {...spies} />);
    expectItem(button('Play Intro'), false);
    fireEvent.click(button('Play Intro'));
    expect(spies.onPlay).not.toHaveBeenCalled();
    const intro = within(screen.getByRole('toolbar', { name: 'Actions for Intro' }));
    for (const name of ['Move earlier', 'Move later', 'Remove']) expectItem(intro.getByRole('button', { name }), false);
    expect(intro.getByRole('button', { name: 'Move earlier' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(intro.getByRole('button', { name: 'Move later' }));
    fireEvent.click(intro.getByRole('button', { name: 'Remove' }));
    expect(spies.onMove.mock.calls).toEqual([['a', 1]]);
    expect(spies.onRemove.mock.calls).toEqual([['a']]);
  });
});

describe('the panels', () => {
  it('regression: paid media tabs are icons, with the text of the open one', () => {
    render(<CanvasAdsPanel onClose={vi.fn()} />);
    expectItem(tab('Ad accounts'), true);
    expectItem(tab('Campaigns'), false);
    fireEvent.click(tab('Campaigns'));
    expectItem(tab('Campaigns'), true);
    expect(screen.getByText('campaigns open')).toBeInTheDocument();
  });

  it('regression: social tabs are icons, with the text of the open one', () => {
    render(<CanvasSocialPanel boardMedia={[]} onAddFeed={vi.fn()} onAddCampaign={vi.fn()} onClose={vi.fn()} />);
    expectItem(tab('Accounts'), true);
    expectItem(tab('Compose'), false);
    fireEvent.click(tab('Compose'));
    expectItem(tab('Compose'), true);
  });
});

describe('the phase stepper', () => {
  it('regression: names only the phase you are in, and an arrow key does not change the phase', () => {
    const change = vi.fn();
    renderWithPhase(<PhaseStepper phase="make" onPhaseChange={change} />, { phase: 'make', signals: ALL_SIGNALS });
    expectItem(screen.getByRole('tab', { name: /^Make, / }), true);
    const run = screen.getByRole('tab', { name: /^Run, / });
    expectItem(run, false);
    screen.getByRole('tab', { name: /^Make, / }).focus();
    fireEvent.keyDown(screen.getByRole('tab', { name: /^Make, / }), { key: 'ArrowRight' });
    expect(run).toHaveFocus();
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(run);
    expect(change).toHaveBeenCalledExactlyOnceWith('run');
  });

  it('regression: the phone sheet has room, so it names every phase', () => {
    renderWithPhase(<PhaseStepper phase="make" onPhaseChange={vi.fn()} variant="sheet" />, { phase: 'make', signals: ALL_SIGNALS });
    for (const step of screen.getAllByRole('tab')) expectItem(step, true);
  });
});

describe('the résumé editor', () => {
  const family = deriveResume(createResumeFamily({ title: 'Uploaded', markdown: '# Ada', idFactory: () => 'original' }), 'Portfolio', { idFactory: () => 'derived' });
  const show = (shown: CanvasResumeFamily, props: Partial<React.ComponentProps<typeof CanvasResumeEditor>> = {}) => {
    const onEdit = vi.fn();
    render(<CanvasResumeEditor data={{ kind: 'resume', title: 'Uploaded', ...resumeNodePatch(shown) }} onEdit={onEdit} {...props} />);
    fireEvent.click(tab('Details'));
    return onEdit;
  };

  it('regression: sections, views and actions are icons; what is open or on shows its text', () => {
    const onEdit = show(updateResumeFamilySettings(family, { watched: true }));
    expectItem(tab('Details'), true);
    expectItem(tab('Document'), false);
    expectItem(tab('Preview'), true);
    expectItem(tab('Compare'), false);
    expectItem(button('Continuous'), true);
    expectItem(button('Paged'), false);
    expect(button('Unwatch')).toHaveAttribute('aria-pressed', 'true');
    expectItem(button('Delete version'), false);
    fireEvent.click(button('Unwatch'));
    expect(onEdit).toHaveBeenCalledOnce();
    expect((onEdit.mock.calls[0]![0] as { resumeFamily: CanvasResumeFamily }).resumeFamily.watched).toBe(false);
  });

  it('regression: an arrow key on the view tabs stays in the section', () => {
    show(family);
    tab('Preview').focus();
    fireEvent.keyDown(tab('Preview'), { key: 'ArrowRight' });
    expect(tab('Compare')).toHaveFocus();
    expect(tab('Details')).toHaveAttribute('aria-selected', 'true');
  });

  it('regression: a pasted job description is still there after a look at another section', () => {
    show(family);
    fireEvent.click(tab('Tools'));
    fireEvent.change(screen.getByLabelText('Job description'), { target: { value: 'Analyst' } });
    fireEvent.click(tab('Details'));
    fireEvent.click(tab('Tools'));
    expect(screen.getByLabelText('Job description')).toHaveValue('Analyst');
  });

  it('regression: a version import that fails says why beside the file, and writes nothing', async () => {
    vi.mocked(importResumeSource).mockRejectedValue(new Error('unreadable'));
    const onEdit = show(family);
    const file = new File(['[]'], 'broken.json', { type: 'application/json' });
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
    fireEvent.click(button('Import and structure'));
    expect(await screen.findByRole('alert')).toHaveTextContent('This JSON Resume is not a valid object.');
    expect(screen.getByText('broken.json')).toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('regression: a share list or link that fails says so instead of reading as no links', async () => {
    const shareActions = {
      list: vi.fn().mockRejectedValue(new Error('The list did not load.')),
      create: vi.fn().mockRejectedValue(new Error('Save this canvas first.')),
      revoke: vi.fn(),
    };
    show(updateResumeFamilySettings(family, { privacy: 'public' }), { shareActions });
    fireEvent.click(button('Share résumé'));
    expect(await screen.findByText('The list did not load.')).toHaveAttribute('role', 'alert');
    fireEvent.click(button('Copy public link'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Save this canvas first.'));
    expect(shareActions.create).toHaveBeenCalledExactlyOnceWith('view');
    expect(shareActions.list).toHaveBeenCalledOnce();
  });
});
