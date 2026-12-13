/**
 * What the knowledge graph adds to the ONE code surface's read mode (`@builderforce/code-editor`): its theme tones, and
 * its symbol rails, lens lines, call badges, gutter glyphs and drillable names as DECORATIONS (data and render slots).
 * The surface knows rows and tints; what a symbol, a call or a lens is stays here, in the graph's records.
 */

import { Fragment, useMemo, type CSSProperties, type ReactNode } from 'react';
import { ROW_PX, type LensMark, type ReadDecorations, type Token } from '@builderforce/code-editor';
import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { cssVar, type ThemeTone } from '../../scene/themeColors';
import { ShapeGlyph } from '../../surface/LegendGlyph';
import { actionGlyph, type ActionGlyphName } from '../../surface/ui/glyphs';
import { TYPE } from '../../surface/ui/type';
import type { SymbolRecord } from '../../types';
import { drillRefForName, railShape, type CallStep, type Lens, type RailKind } from './codeText';
import { visibleLensActions, type LensActionId, type LensCtx } from './lensActions';
import { LINK_BUTTON } from './linkButton';

/** The gutter rail's tone per symbol kind (the rows of the symbol being read take the accent instead). */
export const RAIL_TONE: Readonly<Record<RailKind, ThemeTone>> = { class: 'line3', method: 'nodeSymbol', field: 'nodeEntity' };

/** A lens link (`LENS_ACTIONS`): a class's references, Show in map; a method's callers, Drill in; and Out, Simulate, Restructure. */
export type LensAction = LensActionId;

/** The gutter's glyph column (a symbol's shape on its first line), and the mark inside it. */
const GLYPH_PX = 14;

/** A call's number in the gutter, on the accent; the current call's on the partner amber (as on the stage). A button that goes to the call when `onClick` is given. */
function StepBadge({ n, count, current, aria, onClick }: { n: number; count: number; current: boolean; aria: string; onClick?: (() => void) | undefined }) {
    const style: CSSProperties = { display: 'inline-block', minWidth: '2ch', borderRadius: 8, ...TYPE.meta, fontWeight: 700, lineHeight: `${ROW_PX - 4}px`, background: cssVar(current ? 'partner' : 'accent'), color: cssVar('onAccent') };
    const props = { 'data-code-step': n, 'data-current': current ? '' : undefined, 'aria-label': fillTemplate(aria, { n, count }) };
    if (!onClick) return <span {...props} style={style}>{n}</span>;
    return <button type="button" {...props} onClick={(e) => { e.stopPropagation(); onClick(); }} style={{ ...style, border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}>{n}</button>;
}

/** A lens link: muted, the acting one (Show in map, Drill in) on the accent; plain text when nothing handles it. */
function LensLink({ text, glyph, go = false, onClick }: { text: string; glyph?: ActionGlyphName | undefined; go?: boolean | undefined; onClick?: (() => void) | undefined }) {
    const style: CSSProperties = { color: cssVar(go ? 'accent' : 'muted') };
    const body = <>{glyph && <span aria-hidden="true" style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 4 }}>{actionGlyph(glyph)}</span>}{text}</>;
    if (!onClick) return <span style={style}>{body}</span>;
    return <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} style={{ ...LINK_BUTTON, ...style, textDecoration: 'none' }}>{body}</button>;
}

/** The lens line above a definition: the visible rows of `LENS_ACTIONS`, drawn in order (no branch per action here). */
function LensLine({ lens, labels, ctx, onLens }: { lens: Lens; labels: KnowledgeGraphLabels; ctx: LensCtx | null; onLens?: ((action: LensAction, lens: Lens) => void) | undefined }) {
    const t = labels.surface.code;
    return (
        <>
            {visibleLensActions(lens, ctx).map((row, i) => (
                <Fragment key={row.id}>
                    {i > 0 && ' · '}
                    <LensLink go={row.go} glyph={row.glyph} text={row.label(t, lens, ctx)} onClick={onLens ? () => onLens(row.id, lens) : undefined} />
                </Fragment>
            ))}
        </>
    );
}

export interface DecorationInput {
    path: string;
    labels: KnowledgeGraphLabels;
    records: readonly SymbolRecord[];
    onDrill?: ((ref: string) => void) | undefined;
    steps?: readonly CallStep[] | undefined;
    currentStep: number;
    onStep?: ((index: number) => void) | undefined;
    rails?: ReadonlyMap<number, RailKind> | null | undefined;
    lens?: ReadonlyMap<number, Lens> | null | undefined;
    onLens?: ((action: LensAction, lens: Lens) => void) | undefined;
    lensCtx: LensCtx | null;
}

/** The graph's decorations for one open file: rails, lens lines, call badges, the gutter's glyphs and drillable names. */
export function useCodeDecorations({ path, labels, records, onDrill, steps, currentStep, onStep, rails, lens, onLens, lensCtx }: DecorationInput): ReadDecorations {
    const t = labels.surface.code;
    const railMarks = useMemo(() => {
        if (!rails) return null;
        const marks = new Map<number, { kind: string; color: string }>();
        rails.forEach((kind, line) => marks.set(line, { kind, color: cssVar(RAIL_TONE[kind]) }));
        return marks;
    }, [rails]);
    const lensByRef = useMemo(() => new Map([...(lens?.values() ?? [])].map((l) => [l.ref, l])), [lens]);
    // The first call on a line owns its badge.
    const badges = useMemo(() => {
        const out = new Map<number, ReactNode>();
        const count = steps?.length ?? 0;
        const seen = new Set<number>();
        steps?.forEach((s, i) => {
            if (seen.has(s.line)) return;
            seen.add(s.line);
            out.set(s.line, <StepBadge n={i + 1} count={count} current={currentStep === i} aria={t.stepAria} onClick={onStep ? () => onStep(i) : undefined} />);
        });
        return out;
    }, [steps, currentStep, onStep, t.stepAria]);
    // A symbol's shape on its first line, a warning instead when it carries an anti-pattern; the column exists only with the facts.
    const gutterGlyph = useMemo(() => {
        if (!lensCtx) return undefined;
        return (line: number | null) => {
            const l = line === null ? undefined : lens?.get(line);
            const warn = l ? lensCtx.facts.antiPatternOf(l.ref) : null;
            return (
                <span data-gutter-glyph={l?.ref ?? ''} style={{ flex: `0 0 ${GLYPH_PX}px`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    {l && (warn ? <span role="img" aria-label={fillTemplate(t.gutterWarn, { name: lensCtx.kindName?.(warn.kind) ?? warn.kind })} data-gutter-warn style={{ display: 'inline-flex', flex: 'none', color: cssVar('violation') }}>{actionGlyph('warning')}</span> : <ShapeGlyph shape={railShape(l.kind)} tone={RAIL_TONE[l.kind]} size={GLYPH_PX - 4} />)}
                </span>
            );
        };
    }, [lensCtx, lens, t.gutterWarn]);
    return {
        rails: railMarks,
        lens,
        renderLens: (mark: LensMark) => { const l = lensByRef.get(mark.ref); return l ? <LensLine lens={l} labels={labels} ctx={lensCtx} onLens={onLens} /> : null; },
        gutterGlyph,
        badges,
        badgeColumn: (steps?.length ?? 0) > 0,
        // A method name drills into that symbol (`drillRefForName`); keywords and unknown names stay text.
        renderToken: (tok: Token, _line: number, interactive: boolean) => {
            const ref = interactive && tok.kind === 'plain' && onDrill ? drillRefForName(tok.text, records, path) : null;
            if (!ref || !onDrill) return undefined;
            return (
                <button type="button" data-code-drill={ref} aria-label={fillTemplate(t.drillAria, { name: tok.text })} onClick={(e) => { e.stopPropagation(); onDrill(ref); }} style={LINK_BUTTON}>
                    {tok.text}
                </button>
            );
        },
    };
}
