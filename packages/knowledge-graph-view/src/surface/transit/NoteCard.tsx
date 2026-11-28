/**
 * THE card shell of the stage (the design's `#note`): docked in the stage's top-left corner (not anchored to a mark), a
 * header (the shape's glyph, its mono bold name, its kind at the right), a facts row, an actions row, and, under a rule,
 * the answer to the question being asked. A station, a symbol and a call site all compose this one shell; what differs is
 * only the `facts`, `acts` and `answer` they hand it. Every row wraps, so nothing overflows at 360px. Tokens only.
 */

import type { CSSProperties, ReactNode, Ref } from 'react';
import { cssVar } from '../../scene/themeColors';
import { actionGlyph } from '../ui/glyphs';
import { FONT_MONO, TYPE } from '../ui/type';
import { useCardCollapsed } from './useCardCollapsed';

/** The card's widest column; inside the stage it leaves the level rail its room (`calc(100% - 120px)` narrow, `- 130px` wide). */
export const NOTE_WIDTH = 360;

export interface NoteAnswer {
    icon: ReactNode;
    /** The question, bold. */
    lead: string;
    /** What it answers ("3 stations"); may be empty when every station does. */
    text: string;
}

export interface NoteCardProps {
    ariaLabel: string;
    glyph: ReactNode;
    name: string;
    kind: string;
    onKind?: (() => void) | undefined;
    detail?: ReactNode;
    /** Under the header: a path and lines, a loading or no-symbols note. */
    meta?: ReactNode;
    /** The facts row. */
    facts?: ReactNode;
    /** The actions row. */
    acts?: ReactNode;
    answer?: NoteAnswer | null | undefined;
    /** The stage box is narrow (≤ 900px): the card leaves 120px at the right for the level rail. */
    narrow?: boolean | undefined;
    boxRef?: Ref<HTMLElement> | undefined;
    /** `data-*` role of this card (`station`, `symbol`, `call-site`). */
    role: string;
    /** A transient card (the call site): a focusable dialog with a × in its header. Absent ⇒ no close (the pick owns the card). */
    close?: { label: string; onClose(): void } | undefined;
    /** The chevron's accessible name and tip, from the labels catalog (`surface.map.card.collapse` / `.expand`). */
    toggleLabels: { collapse: string; expand: string };
}

const shell = (narrow: boolean): CSSProperties => ({
    position: 'absolute', zIndex: 3, left: 10, top: 10, width: `min(${NOTE_WIDTH}px, calc(100% - ${narrow ? 120 : 130}px))`, boxSizing: 'border-box',
    display: 'flex', flexDirection: 'column', borderRadius: 6, background: cssVar('panel'), color: cssVar('muted'), border: `1px solid ${cssVar('border')}`,
    boxShadow: `0 4px 14px color-mix(in srgb, ${cssVar('text')} 18%, transparent)`, pointerEvents: 'auto', ...TYPE.body,
});
const closeButton: CSSProperties = { border: 0, background: 'transparent', color: cssVar('muted'), cursor: 'pointer', minHeight: 24, minWidth: 24, padding: 0, font: 'inherit' };

export function NoteCard({ ariaLabel, glyph, name, kind, onKind, detail, meta, facts, acts, answer, narrow = false, boxRef, role, close, toggleLabels }: NoteCardProps) {
    const [collapsed, toggleCollapsed] = useCardCollapsed();
    const toggleLabel = collapsed ? toggleLabels.expand : toggleLabels.collapse;
    return (
        <section ref={boxRef} aria-label={ariaLabel} data-note-card={role} style={shell(narrow)} {...(close ? { role: 'dialog', tabIndex: -1 } : null)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px 0', color: cssVar('text') }}>
                <span style={{ display: 'inline-flex', flexShrink: 0 }}>{glyph}</span>
                <b data-note-name title={name} style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{name}</b>
                {onKind
                    ? <button type="button" onClick={onKind} style={{ ...closeButton, ...TYPE.meta, flexShrink: 0, marginInlineStart: 'auto', textDecoration: 'underline', whiteSpace: 'nowrap' }}>{kind}</button>
                    : <span style={{ flexShrink: 0, marginInlineStart: 'auto', ...TYPE.meta, whiteSpace: 'nowrap' }}>{kind}</span>}
                <button type="button" data-note-toggle aria-expanded={!collapsed} aria-label={toggleLabel} title={toggleLabel} onClick={toggleCollapsed} style={{ ...closeButton, flexShrink: 0 }}>
                    <span aria-hidden="true" style={{ display: 'inline-block', transform: collapsed ? 'rotate(180deg)' : undefined }}>{actionGlyph('chevronUp')}</span>
                </button>
                {close && <button type="button" aria-label={close.label} title={close.label} onClick={close.onClose} style={{ ...closeButton, flexShrink: 0 }}><span aria-hidden="true">{actionGlyph('close')}</span></button>}
            </div>
            {collapsed && <div style={{ height: 9 }} />}
            {!collapsed && meta && <div style={{ padding: '2px 12px 0', minWidth: 0, overflowWrap: 'anywhere' }}>{meta}</div>}
            {!collapsed && facts && <div data-note-facts style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 12px', padding: '6px 12px 0' }}>{facts}</div>}
            {!collapsed && acts && <div data-note-acts style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '9px 12px 10px' }}>{acts}</div>}
            {!collapsed && detail}
            {!collapsed && answer && (
                <div data-note-answer style={{ display: 'flex', gap: 8, padding: '9px 12px 10px', borderTop: `1px solid ${cssVar('border')}` }}>
                    <span aria-hidden="true" style={{ display: 'inline-flex', marginTop: 1, color: cssVar('accent') }}>{answer.icon}</span>
                    <p style={{ margin: 0, minWidth: 0 }}><b style={{ color: cssVar('text'), fontWeight: 600 }}>{answer.lead}</b>{answer.text ? ` ${answer.text}` : ''}</p>
                </div>
            )}
        </section>
    );
}
