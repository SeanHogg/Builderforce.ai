/**
 * The header row (design prototype `#top`: 38px, the panel background, a bottom border): an Out icon button (climbs one level), the spine as mono crumbs and,
 * right-aligned, the search icon button (it expands into the ask input) and the review status button. The ask
 * input's placeholder is the active question as a sentence; the screenshot picker sits inside it (`askWrap` = `PinpointInput`). The theme switch is the host's,
 * so there is none here.
 *
 * `wrapped` (the prototype's `max-width: 900px` rules, read from the CONTAINER width): the row wraps, the spine takes its own full-width row (below the buttons),
 * the right group fills the first row and ends it, the search icon is gone (the input is simply shown) and the pane switch (Code | Picture | Answer) joins the right group.
 * The cameras, the questions and the commit scrubber are the scene's toolbar (`surface/SceneOverlay.tsx`).
 */

import { useState, type CSSProperties, type ReactNode } from 'react';
import { fillTemplate, type KnowledgeGraphLabels } from './labels';
import { cssVar } from './scene/themeColors';
import { IconBar, type IconName } from '@builderforce/design-system/react';
import { ghostButtonStyle, segItem } from './surface/ui';
import { chromeGlyph } from './surface/ui/glyphs';
import { DiagnosticsButton } from './surface/DiagnosticsButton';
import { TYPE } from './surface/ui/type';
import type { QuestionId } from './surface/questions';
import type { Pane } from './surface/usePane';

export interface ToolbarProps {
    labels: KnowledgeGraphLabels;
    onSearch(q: string): void;
    /** The active question: its sentence is the ask input's placeholder. */
    question: QuestionId;
    /** What `{name}` is in the sentence: the station, the line or the folder. */
    askName: string;
    /** The prototype's ≤900px rules: the row wraps and the spine takes its own row. */
    wrapped: boolean;
    /** The level above ("the line"); null/absent ⇒ the Out button is disabled and says "Top level". */
    outTo?: string | null | undefined;
    onOut?: (() => void) | undefined;
    /** The drill path. */
    spine?: ReactNode;
    /** The review status button: the right group. */
    action?: ReactNode;
    /** The Panels button: whether the drawer is open, and its toggle. */
    /**
     * Whether the drawer can open at all: it holds graph panels, so it exists only once a graph is drawn. Without one the Panels
     * button would do nothing, so it hides itself (the component decides its own visibility). Absent ⇒ available.
     */
    /** The text "Copy diagnostics" copies, taken when pressed; present ⇒ the button shows in every state. */
    diagnostics?: (() => string | Promise<string>) | undefined;
    /**
     * The Code | Picture | Answer switch (`surface/usePane.ts`): at ≤900px all three, at 901..1200px Code | Answer, and none above (three columns). Fewer than two
     * `items` draws nothing.
     */
    panes?: { pane: Pane; items: readonly Pane[]; onPane(pane: Pane): void } | undefined;
    /**
     * Wraps the ask input so the pinpoint input catches a paste or a drop anywhere on it and puts
     * its screenshot button inside: it calls `bar` with that button.
     */
    askWrap?: ((bar: (picker: ReactNode) => ReactNode) => ReactNode) | undefined;
    /** Opens the lines as a sheet where the left panel has collapsed. */
    linesToggle?: ReactNode;
    /** The host's own tools (the VS Code panel's view switch): the first of the right group, left of the search. */
    headerTools?: ReactNode;
}

const icon = (id: string): ReactNode => chromeGlyph(id);
const PANE_ICONS: Record<Pane, IconName> = { code: 'code', picture: 'graph-nodes', answer: 'target' };

export function Toolbar({ labels, onSearch, question, askName, wrapped, outTo, onOut, spine, action, diagnostics, panes, askWrap, linesToggle, headerTools }: ToolbarProps) {
    // null = nothing typed. The input is in the row only while asking (the search button expands it), except where the row wraps: the button is gone there, so the input stays.
    const [typed, setTyped] = useState<string | null>(null);
    const [asking, setAsking] = useState(false);
    const s = labels.surface;
    const sentence = fillTemplate(s.askSentence[question], { name: askName });
    const q = typed ?? '';
    const showAsk = asking || wrapped;
    const outLabel = outTo ? fillTemplate(s.overlay.outTo, { name: outTo }) : s.header.topLevel;
    const bar = (picker: ReactNode) => (
        <form
            role="search" onSubmit={(e) => { e.preventDefault(); onSearch(q); }}
            onKeyDown={(e) => { if (e.key === 'Escape' && !wrapped) { e.stopPropagation(); setAsking(false); } }}
            style={{
                flex: wrapped ? '1 1 120px' : '0 1 260px', width: wrapped ? undefined : 260, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, boxSizing: 'border-box',
                height: 'calc(var(--kg-control, 40px) - 2px)', padding: '0 4px 0 10px', borderRadius: 4, border: `1px solid ${cssVar('border')}`, background: cssVar('bg'),
            }}
        >
            <input
                type="search" aria-label={labels.searchLabel} placeholder={sentence} value={q} autoFocus={asking && !wrapped}
                onChange={(e) => setTyped(e.target.value)}
                style={{ flex: 1, minWidth: 0, border: 0, outline: 'none', background: 'transparent', color: cssVar('text'), font: 'inherit', ...TYPE.input }}
            />
            {picker}
        </form>
    );
    const ask = askWrap ? askWrap(bar) : bar(null);
    const row: CSSProperties = wrapped
        ? { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px', padding: '6px 10px' }
        : { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap', minHeight: 38, padding: '0 8px' };
    const right: CSSProperties = wrapped
        ? { display: 'flex', alignItems: 'center', gap: 2, flex: 1, justifyContent: 'flex-end', flexWrap: 'wrap', minWidth: 0 }
        : { display: 'flex', alignItems: 'center', gap: 2, marginInlineStart: 'auto', minWidth: 0 };
    const paneLabels: Record<Pane, string> = { code: s.header.paneCode, picture: s.header.panePicture, answer: s.header.paneAnswer };
    const iconBtn = (label: string, on: boolean) => ({ 'aria-label': label, title: label, style: ghostButtonStyle(on, true) });
    return (
        <div data-testid="kg-header" style={{ ...row, boxSizing: 'border-box', flex: 'none', minWidth: 0, borderBottom: `1px solid ${cssVar('border')}`, background: cssVar('panel') }}>
            <button
                type="button" data-testid="kg-out" disabled={!outTo || !onOut} onClick={onOut} aria-label={outLabel} title={outLabel}
                style={{ ...ghostButtonStyle(false, true), opacity: !outTo || !onOut ? 0.45 : 1, cursor: !outTo || !onOut ? 'default' : 'pointer' }}
            >{icon('out')}</button>
            <div style={wrapped ? { order: 3, flexBasis: '100%', minWidth: 0, display: 'flex' } : { minWidth: 0, display: 'flex', flex: '0 1 auto' }}>{spine}</div>
            <div style={right}>
                {headerTools}
                {panes && panes.items.length > 1 && (
                    <IconBar
                        mode="toggle" label={s.header.panesLabel} value={panes.pane} onPick={(id) => panes.onPane(id as Pane)}
                        items={panes.items.map((id) => segItem(id, paneLabels[id], PANE_ICONS[id]))}
                    />
                )}
                {linesToggle}
                {showAsk ? ask : null}
                {!wrapped && (
                    <button type="button" data-testid="kg-search-button" aria-expanded={asking} onClick={() => setAsking((v) => !v)} {...iconBtn(labels.searchLabel, asking)}>{icon('search')}</button>
                )}
                {action}
                {diagnostics && <DiagnosticsButton labels={labels} text={diagnostics} />}
            </div>
        </div>
    );
}
