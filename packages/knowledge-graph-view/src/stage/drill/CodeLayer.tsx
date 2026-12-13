/**
 * The code pane's source (PRD 43 B1a rule 9, deepest zoom): a file's source, read through the host's `readSource` port
 * (range by symbol span, `codeTargetOf`), filling the code pane (`CodeDock`). Read-only here (editing is the editing
 * PRD's). The lines are drawn by the ONE code surface's `read` mode (`@builderforce/code-editor`, AE-G060): this layer
 * reads the file through the port, draws the header and the notes, and hands the surface the graph's DECORATIONS
 * (`codeDecorations`). "Open at line" hands over to the host's editor (`onOpenSource`); Escape in the lines is Out.
 *
 * The docked pane adds an editor's chrome, all optional: a type rail in the gutter (`rails`), a lens line above each
 * class and method (`lens`, one row tall like every row, so the virtualized panel stays fixed-height and a row index
 * stays an offset), a sticky header naming the enclosing symbols (`sticky`), and a clicked line read
 * instead of the reading line (`onPickLine` / `cursorLine`).
 *
 * No port (the web has no file contents) or a refused read: the panel shows `path:line`, says the code is not
 * available here, and still offers "Open at line" when the host can open one.
 */

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CodeSurface, ROW_PX, type StickyLine } from '@builderforce/code-editor';
import type { CodeMarks } from '@builderforce/code-editor/diff';
import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { CONTROL } from '../../styles';
import { actionGlyph } from '../../surface/ui/glyphs';
import { TYPE } from '../../surface/ui/type';
import type { SourceLocation, SourceReader, SourceText, SymbolRecord } from '../../types';
import { KG_CODE_TONES, KG_CODE_TYPEFACE } from '../../surface/ui/codeTones';
import { RAIL_TONE, useCodeDecorations, type LensAction } from './codeDecorations';
import type { CallStep, CodeTarget, Lens, RailKind } from './codeText';
import type { LensCtx } from './lensActions';

export { ROW_PX, RAIL_TONE };
export type { LensAction };

export interface CodeLayerProps {
    target: CodeTarget;
    reader?: SourceReader | undefined;
    labels: KnowledgeGraphLabels;
    onOpenSource?: ((location: SourceLocation) => void) | undefined;
    onClose(): void;
    /** Escape in the lines: out of the code level (or the drilled level). */
    onOut?: (() => void) | undefined;
    /** Scroll this source line into view (`scrollTopForLine`: the reading line when following, else the top). Selection and the journey step drive it. */
    scrollLine?: number | undefined;
    /** Loaded symbols: a method name in the text drills to one (`drillRefForName`). */
    records?: readonly SymbolRecord[] | undefined;
    /** A method name in the text was clicked. */
    onDrill?: ((ref: string) => void) | undefined;
    /** The source line on the reading line (`READING_AT` down the panel) whenever it changes; the panel highlights that row. */
    onReadingLine?: ((line: number) => void) | undefined;
    /** The open method's numbered calls (`callStepsOf`): a badge in the gutter on each call's line. */
    steps?: readonly CallStep[] | undefined;
    /** The index into `steps` of the current call (`stepAt`), -1 for none. */
    currentStep?: number | undefined;
    /** The open method's lines; rows outside it are dimmed. */
    span?: { startLine: number; endLine: number } | null | undefined;
    /** A step number was clicked (its index into `steps`); the badges are buttons when given. */
    onStep?: ((index: number) => void) | undefined;
    /** The lines of the symbol hovered on the stage; those rows are tinted. */
    marked?: { startLine: number; endLine: number } | null | undefined;
    /** The source lines on screen whenever they change (after a scroll or a measure). */
    onViewport?: ((first: number, last: number) => void) | undefined;
    /** The text read, once per read. */
    onText?: ((text: SourceText) => void) | undefined;
    /** A row was clicked: read that line (`useCodeReading.pickLine`). */
    onPickLine?: ((line: number) => void) | undefined;
    /** A clicked line: it is the reading row until the code scrolls. */
    cursorLine?: number | null | undefined;
    /** The innermost symbol kind per line (`railKinds`): a type rail before the line number. */
    rails?: ReadonlyMap<number, RailKind> | null | undefined;
    /** The lines of the symbol being read: their rail is the accent. */
    railSpan?: { startLine: number; endLine: number } | null | undefined;
    /** A lens line above each class and method (`lensRows`). */
    lens?: ReadonlyMap<number, Lens> | null | undefined;
    /** A lens link was clicked. */
    onLens?: ((action: LensAction, lens: Lens) => void) | undefined;
    /** The facts, the level you are inside and the handlers that exist (`lensActions`): adds the out / simulate / restructure rows and the gutter's glyphs. */
    lensCtx?: LensCtx | null | undefined;
    /** The enclosing symbols pinned above the code for its top line (`stickyChain`). */
    sticky?: ((firstLine: number) => readonly SymbolRecord[]) | undefined;
    /** A sticky row was clicked: go to its line. */
    onJump?: ((line: number) => void) | undefined;
    /** While comparing (PRD 43 C8): the lines of this version the other lacks, as data; tinted `--kg-diff-added` / `--kg-diff-removed`. */
    marks?: CodeMarks | null | undefined;
    /** Comparing, and the earlier version cannot be read here: today's file is shown, and the pane says so. */
    diffNote?: boolean | undefined;
    /** A restructure: the new modules the marked (removed) definitions move to, named in a note. */
    movedTo?: readonly string[] | undefined;
}

type Read = { state: 'loading' } | { state: 'ready'; text: SourceText } | { state: 'none' };

/** The read of `target`'s lines; `none` with no port, on a refusal or a failure. A newer target drops an older answer. */
function useSourceLines(reader: SourceReader | undefined, target: CodeTarget): Read {
    const [read, setRead] = useState<Read>(reader ? { state: 'loading' } : { state: 'none' });
    useEffect(() => {
        if (!reader) { setRead({ state: 'none' }); return undefined; }
        let live = true;
        setRead({ state: 'loading' });
        reader(target.path, { startLine: target.startLine, endLine: target.endLine }).then(
            (text) => { if (live) setRead(text && text.lines.length > 0 ? { state: 'ready', text } : { state: 'none' }); },
            // A refused or failed read is the pane saying the code is not available here; the console keeps the cause.
            (error: unknown) => { console.error('[knowledge-graph-view] reading the source failed', error); if (live) setRead({ state: 'none' }); },
        );
        return () => { live = false; };
    }, [reader, target.path, target.startLine, target.endLine]);
    return read;
}

const button: CSSProperties = {
    minHeight: CONTROL, padding: '0 10px', borderRadius: 7, cursor: 'pointer', font: 'inherit', ...TYPE.pill,
    border: `1px solid ${cssVar('accent')}`, background: cssVar('accent'), color: cssVar('onAccent'),
};

export function CodeLayer({
    target, reader, labels, onOpenSource, onClose, onOut, scrollLine, records = [], onDrill, onReadingLine, steps, currentStep = -1, span, onStep, marked,
    onViewport, onText, onPickLine, cursorLine, rails, railSpan, lens, onLens, lensCtx = null, sticky, onJump, marks, diffNote, movedTo,
}: CodeLayerProps) {
    const t = labels.surface.code, card = labels.surface.map.card;
    const read = useSourceLines(reader, target);
    const lines = read.state === 'ready' ? read.text.lines : [];
    const first = read.state === 'ready' ? read.text.startLine : target.startLine;
    useEffect(() => { if (read.state === 'ready') onText?.(read.text); }, [read, onText]);
    const decorations = useCodeDecorations({ path: target.path, labels, records, onDrill, steps, currentStep, onStep, rails, lens, onLens, lensCtx });
    const stickyLines = useMemo(() => (sticky ? (line: number): readonly StickyLine[] => sticky(line).map((r) => ({ key: r.ref, line: r.line })) : undefined), [sticky]);
    const last = first + Math.max(lines.length, 1) - 1;
    const openLine = scrollLine ?? target.startLine;

    return (
        <div
            role="region" data-code-layer
            aria-label={fillTemplate(t.aria, { name: target.name, from: target.startLine, to: read.state === 'ready' ? last : target.endLine })}
            style={{
                position: 'relative', width: '100%', flex: '1 1 0', boxSizing: 'border-box',
                display: 'grid', gridTemplateRows: 'auto auto 1fr auto auto', gap: 6, padding: 10, borderRadius: 10, background: cssVar('bg'), color: cssVar('text'),
                border: `1px solid ${cssVar('border')}`, boxShadow: '0 8px 28px color-mix(in srgb, currentColor 18%, transparent)', minHeight: 0,
            }}
        >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 }}>
                <b data-code-where style={{ ...TYPE.monoName, overflowWrap: 'anywhere', minWidth: 0 }}>{`${target.path}:${openLine}`}</b>
                <button type="button" aria-label={card.close} onClick={onClose} style={{ border: 0, background: 'transparent', color: cssVar('muted'), cursor: 'pointer', minHeight: 24, minWidth: 24, padding: 0 }}><span aria-hidden="true" style={{ display: 'inline-flex' }}>{actionGlyph('close')}</span></button>
                {diffNote && <span role="note" data-code-diff-note style={{ flexBasis: '100%', ...TYPE.monoMeta }}>{labels.surface.compare.oldNotAvailable}</span>}
                {movedTo && movedTo.length > 0 && <span role="note" data-code-moved-to style={{ flexBasis: '100%', ...TYPE.monoMeta }}>{fillTemplate(labels.surface.compare.movedOut, { modules: movedTo.join(', ') })}</span>}
                {marks && (marks.added.size > 0 || marks.removed.size > 0) && (
                    <span role="note" data-code-marks style={{ flexBasis: '100%', ...TYPE.monoMeta }}>{fillTemplate(labels.surface.compare.codeMarks, { added: marks.added.size, removed: marks.removed.size })}</span>
                )}
            </div>
            {read.state === 'loading' && <div role="status" style={TYPE.monoMeta}>{t.loading}</div>}
            {read.state === 'none' && <div role="note" data-code-unavailable style={TYPE.monoMeta}>{t.unavailable}</div>}
            {read.state === 'ready' && (
                <CodeSurface
                    mode="read"
                    path={target.path} lines={lines} firstLine={first} tones={KG_CODE_TONES} typeface={KG_CODE_TYPEFACE}
                    {...decorations} railSpan={railSpan} span={span} marked={marked} marks={marks} callLine={steps?.[currentStep]?.line ?? null}
                    scrollLine={scrollLine} onReadingLine={onReadingLine} onViewport={onViewport} onPickLine={onPickLine} cursorLine={cursorLine} onOut={onOut}
                    sticky={stickyLines} onJump={onJump} stickyAria={t.stickyAria}
                />
            )}
            {read.state === 'ready' && read.text.truncated && <div style={TYPE.monoMeta}>{fillTemplate(t.truncated, { count: lines.length })}</div>}
            {onOpenSource && (
                <button type="button" data-action="open-at-line" style={{ ...button, justifySelf: 'start' }} onClick={() => onOpenSource({ path: target.path, startLine: openLine, endLine: last })}>
                    {fillTemplate(card.openAtLine, { line: openLine })}
                </button>
            )}
        </div>
    );
}

