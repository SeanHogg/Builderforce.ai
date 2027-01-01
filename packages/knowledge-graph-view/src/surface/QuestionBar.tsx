/**
 * The questions segment of the toolbar: the primary questions as icon buttons (the active one shows its words), an *All {count} questions* button opening a
 * menu of every question, and a "{family} only ✕" chip while the patterns question is narrowed to a family.
 *
 * The lens row is gone: every lens is reachable here. A lens that is a question's twin opens
 * with that question (its menu item says "was the {lens} lens"); a lens with no question
 * (Compare) is a menu item of its own, and picking it does exactly what its old chip did. A
 * question whose data was never collected stays pickable and says so in its tooltip.
 */

import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import type { LensDef } from '../lenses';
import type { LensId } from '../types';
import { allQuestionsLabel, chipLabel, MORE_QUESTIONS, PRIMARY_QUESTIONS, QUESTIONS, questionDef, questionForLens, type QuestionId } from './questions';
import type { Station } from './stations';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { ghostButtonStyle, Menu, pillStyle, segItem, type MenuItem } from './ui';
import { questionGlyph, questionIcon } from './ui/glyphs';

/** A primary question's button (its id, chip words and icon): the live bar and the World HUD's pending row both draw it. */
export const questionSegItem = (labels: KnowledgeGraphLabels, id: QuestionId): IconBarItem => segItem(id, chipLabel(labels, id), questionIcon(id));

/** The All questions trigger's content: the icon of the question it names (else More), its words and the ▾. */
export const moreTrigger = (glyphId: string, words: string) => <>{questionGlyph(glyphId) ?? questionGlyph('more')}<span className="kg-more-words">{words}</span><span aria-hidden="true"> ▾</span></>;

export interface QuestionBarProps {
    labels: KnowledgeGraphLabels;
    stations: readonly Station[];
    question: QuestionId;
    onQuestion(id: QuestionId): void;
    /** The lenses available now (the host's subset, applicable to the graph). Absent ⇒ questions only. */
    lenses?: readonly LensDef[] | undefined;
    lens?: LensId | undefined;
    /** Picks a lens that has no question of its own (Compare). */
    onLens?: ((id: LensId) => void) | undefined;
    /** The pattern family the patterns question is narrowed to; null/absent ⇒ no chip. */
    family?: string | null | undefined;
    onClearFamily?: (() => void) | undefined;
}

const LENS_PREFIX = 'lens:';

/** The picked lens when it has no question of its own (Compare) and is on offer; null otherwise. */
export function lensOnlyOf(lenses: readonly LensDef[] | undefined, lens: LensId | undefined): LensId | null {
    return lens !== undefined && questionForLens(lens) === undefined && lenses?.some((l) => l.id === lens) === true ? lens : null;
}

/**
 * The All questions menu (mockup M:2026-2031): every question in the registry's order, then every lens that has no question.
 * A question whose data was never collected says so in its tooltip (given the stations), as a chip does.
 */
export function moreItems(
    labels: KnowledgeGraphLabels, question: QuestionId, lenses: readonly LensDef[] | undefined, lens: LensId | undefined, stations: readonly Station[] = [],
): MenuItem[] {
    const sub = (id: LensId) => fillTemplate(labels.surface.overlay.lensSub, { lens: labels.lenses[id] });
    const lensOnly = lensOnlyOf(lenses, lens);
    const items: MenuItem[] = QUESTIONS.map((q) => ({
        id: q.id, label: labels.surface.questions[q.id], selected: lensOnly === null && q.id === question, ...(q.lens ? { sub: sub(q.lens) } : {}),
        ...(stations.length && q.status(stations) === 'not-set-up' ? { title: `${labels.surface.questions[q.id]} · ${labels.surface.answerNotSetUp}` } : {}),
    }));
    for (const l of lenses ?? []) {
        if (questionForLens(l.id)) continue;
        items.push({ id: `${LENS_PREFIX}${l.id}`, label: labels.lenses[l.id], sub: sub(l.id), selected: lens === l.id });
    }
    return items;
}

export function QuestionBar({ labels, stations, question, onQuestion, lenses, lens, onLens, family, onClearFamily }: QuestionBarProps) {
    const s = labels.surface;
    const items = moreItems(labels, question, lenses, lens, stations);
    // "All 13 questions": the trigger's visible words ARE its accessible name and the menu's.
    const all = allQuestionsLabel(labels);
    // A lens with no question (Compare) is a More item of its own; while it is the active pick no button is lit, and the trigger names it.
    const lensOnly = lensOnlyOf(lenses, lens);
    const moreActive = lensOnly !== null || MORE_QUESTIONS.some((q) => q.id === question);
    const moreName = lensOnly !== null ? labels.lenses[lensOnly] : s.questions[question];
    const status = (id: QuestionId) => questionDef(id).status(stations);
    const hint = (id: QuestionId, lensId: LensId | undefined) => [
        lensId && lenses?.some((l) => l.id === lensId) ? fillTemplate(s.overlay.lensSub, { lens: labels.lenses[lensId] }) : '',
        status(id) === 'not-set-up' ? s.answerNotSetUp : '',
    ].filter(Boolean).join(' · ') || undefined;
    const pick = (id: string) => {
        if (id.startsWith(LENS_PREFIX)) onLens?.(id.slice(LENS_PREFIX.length) as LensId);
        else onQuestion(id as QuestionId);
    };

    return (
        <>
            <IconBar
                mode="toggle" label={s.questionsLabel} value={lensOnly === null ? question : null} onPick={(id) => onQuestion(id as QuestionId)}
                items={PRIMARY_QUESTIONS.map((q) => ({
                    ...questionSegItem(labels, q.id), tone: status(q.id) === 'not-set-up' ? 'unset' as const : undefined,
                    ...(hint(q.id, q.lens) ? { title: `${chipLabel(labels, q.id)} · ${hint(q.id, q.lens)}` } : {}),
                }))}
            />
            {/* Beside the row, not in it: the row scrolls inside itself, which would clip the menu's panel. */}
            <Menu
                label={all} active={moreActive} items={items} onSelect={pick} panelStyle={{ minWidth: 300, maxWidth: 'calc(100vw - 24px)' }}
                title={all} triggerLabel={moreActive ? moreName : all} triggerStyle={ghostButtonStyle(moreActive)}
                trigger={moreTrigger(moreActive && !lensOnly ? question : 'more', moreActive ? moreName : all)}
            />
            {family && (
                <button
                    type="button" data-family-chip={family} aria-label={fillTemplate(s.overlay.clearFamily, { family })} title={fillTemplate(s.overlay.clearFamily, { family })}
                    style={pillStyle(true)} onClick={onClearFamily}
                >
                    {fillTemplate(s.overlay.familyOnly, { family })}<span aria-hidden="true"> ✕</span>
                </button>
            )}
        </>
    );
}
