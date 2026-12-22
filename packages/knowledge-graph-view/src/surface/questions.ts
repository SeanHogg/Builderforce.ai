/**
 * The questions (PRD 38, Option B+): the old lenses recast as things a person asks. Each is
 * a ROW: the lens it opens where one exists (so `initialLens` and every lens id keep
 * working), a predicate over stations that says which ones answer it, a note per lit
 * station, and what data it needs. Nothing in the surface branches on a question id except
 * through this table.
 *
 * The set and its order are the mockup's thirteen (agent-world M:2026-2031): three primaries in the HUD (What does it look
 * like?, What can I clean up?, What am I missing?) and "All 13 questions" listing every one. A row's effect beyond its
 * paint is data too: `view` is the camera it shows (Where does it go? → Flow), `ghosts` stands a ghost shell over each
 * missing fundamental on an empty lot (What am I missing?, `capabilities`).
 */

import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { counted } from './plural';
import { isUntested } from './coverageThreshold';
import type { LensId, ViewMode } from '../types';
import type { Line, LinesModel } from './lines';
import { metricStatus, type MetricStatus } from './overlays';
import type { Station } from './stations';

export type QuestionId =
    | 'look' | 'where' | 'wrong' | 'untested' | 'patterns' | 'changed' | 'callers' | 'copied' | 'unused' | 'claims' | 'layers' | 'knowledge' | 'missing';

export type NoteKey = 'patterns' | 'copied' | 'unused' | 'claims' | 'layers' | 'knowledge' | 'changed';

export interface QuestionContext {
    lines: LinesModel;
    /** The selected line, if any. */
    line: Line | null;
    /** The selected station, if any. */
    selected: Station | null;
    /** The pattern family the patterns question is narrowed to ("Behavioural only"), if any. */
    family?: string | null;
}

export interface QuestionDef {
    id: QuestionId;
    /** The lens this question opens (the question set replaces the lens chips, not the ids). */
    lens?: LensId;
    /** Shown as a chip; the rest sit under More. */
    primary: boolean;
    /** Which stations answer it. */
    matches(s: Station, ctx: QuestionContext): boolean;
    /** The line of text a lit station carries, as a label key and its value. */
    note(s: Station): { key: NoteKey; value: string | number } | null;
    /** Whether the data it needs exists. */
    status(stations: readonly Station[]): MetricStatus;
    /** Answered by the selected line (the path): it lights that line's stations, and every station while none is chosen. */
    lineScoped?: true;
    /** Its answer is every station (it reads them all, as layers): it dims nothing. */
    everywhere?: true;
    /** The camera asking it shows, when that camera is on offer. */
    view?: ViewMode;
    /** The world stands a named ghost building on an empty lot for each missing fundamental (`capabilities`). */
    ghosts?: true;
    /** The world camera's distance asking it flies to, in world units (the mockup's `zoomTo`, M:3222): the rig's zoom track. */
    zoomTo?: number;
}

const ready = (): MetricStatus => 'ready';
/** Ready once any station carries the reading; a graph no file carries it in has never been analysed for it. */
const carried = (pick: (s: Station) => number) => (stations: readonly Station[]): MetricStatus => (stations.some((s) => pick(s) > 0) ? 'ready' : 'not-set-up');
const linesOf = (ctx: QuestionContext, id: string): string[] => ctx.lines.lines.filter((l) => l.stops.includes(id)).map((l) => l.id);
const count = (key: NoteKey, value: number) => (value > 0 ? { key, value } : null);
const onLine = (s: Station, ctx: QuestionContext): boolean => (ctx.line ? ctx.line.stops.includes(s.id) : true);
const covStatus = (stations: readonly Station[]): MetricStatus => metricStatus('cov', stations);

export const QUESTIONS: readonly QuestionDef[] = [
    // The picture itself: the default, the selected line lit when one is chosen (the old "where" reading, kept).
    { id: 'look', lens: 'structure', primary: true, lineScoped: true, status: ready, note: () => null, matches: onLine },
    // The same path, shown as the Flow camera (M:2027 `view:flow`).
    { id: 'where', primary: false, lineScoped: true, view: 'flow', status: ready, note: () => null, matches: onLine },
    {
        // The HUD chip reads "What can I clean up?" (`questionChips`); the list reads "What is wrong?" (M:2027).
        id: 'wrong', primary: true, status: ready, note: () => null,
        matches: (s) => s.findingIds.length > 0 || s.anti >= 3,
    },
    {
        id: 'untested', primary: false, note: () => null,
        status: covStatus,
        matches: (s) => isUntested(s.cov),
    },
    {
        id: 'patterns', primary: false,
        note: (s) => (s.patterns.length ? { key: 'patterns', value: s.patterns.join(' · ') } : null),
        status: (stations) => (stations.some((s) => s.patterns.length > 0) ? 'ready' : 'not-set-up'),
        matches: (s, ctx) => s.patterns.length > 0 && (!ctx.family || s.patterns.includes(ctx.family)),
    },
    {
        id: 'changed', lens: 'live', primary: false, status: ready,
        note: (s) => (s.changed ? { key: 'changed', value: 1 } : null),
        matches: (s) => s.changed,
    },
    {
        id: 'callers', lens: 'links', primary: false, status: ready, note: () => null,
        matches: (s, ctx) => {
            const mine = linesOf(ctx, s.id);
            if (!ctx.selected) return mine.length > 1;
            const theirs = linesOf(ctx, ctx.selected.id);
            return mine.some((id) => theirs.includes(id));
        },
    },
    {
        id: 'copied', lens: 'duplication', primary: false, status: carried((s) => s.dup),
        note: (s) => count('copied', s.dup), matches: (s) => s.dup > 0,
    },
    {
        id: 'unused', lens: 'unused', primary: false, status: carried((s) => s.unused),
        note: (s) => count('unused', s.unused), matches: (s) => s.unused > 0,
    },
    {
        id: 'claims', lens: 'claims', primary: false, status: carried((s) => s.claims),
        note: (s) => count('claims', s.claims), matches: (s) => s.claims > 0,
    },
    {
        id: 'layers', lens: 'partitions', primary: false, status: ready, everywhere: true,
        note: (s) => (s.layer ? { key: 'layers', value: s.layer } : null), matches: () => true,
    },
    {
        id: 'knowledge', lens: 'knowledge', primary: false, status: carried((s) => s.facts),
        note: (s) => count('knowledge', s.facts), matches: (s) => s.facts > 0,
    },
    // What is not there yet: the fundamentals the app lacks (`capabilities`), each a named ghost building on an empty lot
    // (M:2054, M:2482). It lights no existing part — the code that IS there is not the answer — so it dims nothing.
    // Asking it zooms out to 66 (M:3222), so the lots beside the city are in view.
    { id: 'missing', primary: true, ghosts: true, everywhere: true, zoomTo: 66, status: ready, note: () => null, matches: () => true },
];

export const PRIMARY_QUESTIONS: readonly QuestionDef[] = QUESTIONS.filter((q) => q.primary);
export const MORE_QUESTIONS: readonly QuestionDef[] = QUESTIONS.filter((q) => !q.primary);

/** A primary question's chip words: its HUD wording where it has one ("What can I clean up?"), else its list words. */
export const chipLabel = (labels: KnowledgeGraphLabels, id: QuestionId): string => labels.surface.questionChips[id] ?? labels.surface.questions[id];

/** The All questions trigger's words, which are also its accessible name: "All {count} questions", counted off the registry (mockup M:3534). */
export const allQuestionsLabel = (labels: KnowledgeGraphLabels): string => fillTemplate(labels.surface.allQuestions, { count: QUESTIONS.length });

export function questionDef(id: QuestionId): QuestionDef {
    return QUESTIONS.find((q) => q.id === id) ?? QUESTIONS[0]!;
}

/** The question a lens belongs to, when one does (Compare has none). */
export function questionForLens(lens: LensId): QuestionId | undefined {
    return QUESTIONS.find((q) => q.lens === lens)?.id;
}

/** The ids of the stations that answer the question. `null` means every station does. */
export function litStations(id: QuestionId, stations: readonly Station[], ctx: QuestionContext): Set<string> | null {
    const q = questionDef(id);
    // A question whose data was never collected has no answer to light: it dims nothing (the answer line says "not set up").
    if (q.everywhere || (q.lineScoped && !ctx.line) || q.status(stations) === 'not-set-up') return null;
    return new Set(stations.filter((s) => q.matches(s, ctx)).map((s) => s.id));
}

/** What a question answers: its data is not there, nothing matches, N stations do, or every station does. */
export type Answer = { kind: 'not-set-up' } | { kind: 'none' } | { kind: 'count'; count: number } | { kind: 'all' };

/**
 * The ONE reading of a question's answer, for the ask bar's note and the scene alike. Pure:
 * `surface.lit` is what the surface lights (`null` = every station), so a search or a pinpoint
 * that focused refs is answered as the stations it lit.
 */
export function answerFor(question: QuestionId, surface: { stations: { stations: readonly Station[] }; lit: ReadonlySet<string> | null }): Answer {
    if (questionDef(question).status(surface.stations.stations) === 'not-set-up') return { kind: 'not-set-up' };
    // `null` (or a surface that lights nothing in particular) answers every station.
    if (surface.lit == null) return { kind: 'all' };
    return surface.lit.size === 0 ? { kind: 'none' } : { kind: 'count', count: surface.lit.size };
}

/** The answer in words ("No station matches", "Not set up…", "{n} stations"); empty when every station answers. */
export function answerLine(answer: Answer, labels: KnowledgeGraphLabels): string {
    const s = labels.surface;
    switch (answer.kind) {
        case 'not-set-up': return s.answerNotSetUp;
        case 'none': return s.answerNone;
        case 'count': return counted(labels, 'station', answer.count);
        default: return '';
    }
}
