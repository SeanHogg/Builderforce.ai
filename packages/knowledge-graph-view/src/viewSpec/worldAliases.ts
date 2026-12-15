/** The mockup's names for the knowledge view's presets, heights and questions (What's where's `colour:`, `height:`, `question:` targets). */
import { BUILDING_HEIGHTS, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import type { PresetId } from '../surface/overlays';
import { QUESTIONS, type QuestionId } from '../surface/questions';

const COLOUR_PRESETS: Readonly<Record<string, PresetId>> = { risk: 'risk', changes: 'activity', tests: 'quality', agent: 'ownership' };
const HEIGHT_METRICS: Readonly<Record<string, BuildingHeight>> = { lines: 'loc' };
/** The mockup's "clean up" and "what is missing" questions are the patterns and untested questions here. */
const QUESTION_ALIASES: Readonly<Record<string, QuestionId>> = { cleanup: 'patterns', missing: 'untested' };

export const presetOf = (id: string): PresetId | undefined => COLOUR_PRESETS[id];

export function heightOf(id: string): BuildingHeight | undefined {
    const metric = HEIGHT_METRICS[id] ?? id;
    return (BUILDING_HEIGHTS as readonly string[]).includes(metric) ? metric as BuildingHeight : undefined;
}

export function questionOf(id: string): QuestionId | undefined {
    const question = QUESTION_ALIASES[id] ?? id;
    return QUESTIONS.find(q => q.id === question)?.id;
}
