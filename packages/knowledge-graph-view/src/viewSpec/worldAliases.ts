/** The mockup's names for the knowledge view's presets, heights and questions (What's where's `colour:`, `height:`, `question:` targets). */
import { BUILDING_HEIGHTS, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import { colourOption } from '../surface/colourPresets';
import type { PresetId } from '../surface/overlays';
import { QUESTIONS, type QuestionId } from '../surface/questions';

const HEIGHT_METRICS: Readonly<Record<string, BuildingHeight>> = { lines: 'loc' };
/** The mockup's "clean up" chip is the "What is wrong?" question here (M:2027: both go to `question:cleanup`). */
const QUESTION_ALIASES: Readonly<Record<string, QuestionId>> = { cleanup: 'wrong' };

/** The preset a mockup colour paints with (the HUD's Colour table); None and unknown ids have none. */
export const presetOf = (id: string): PresetId | undefined => colourOption(id)?.preset;

export function heightOf(id: string): BuildingHeight | undefined {
    const metric = HEIGHT_METRICS[id] ?? id;
    return (BUILDING_HEIGHTS as readonly string[]).includes(metric) ? metric as BuildingHeight : undefined;
}

export function questionOf(id: string): QuestionId | undefined {
    const question = QUESTION_ALIASES[id] ?? id;
    return QUESTIONS.find(q => q.id === question)?.id;
}
