/**
 * The world HUD's Colour choices (agent-world mockup `COLOURS`, M:2032): None, Changes, Tests, Risk, Agent. Each is a ROW
 * naming the overlay preset it paints with (None turns the colour channel off), its label key and, for Agent, the note the
 * menu shows. The HUD trigger reads "Colour: {current}"; the `colour:` go-to target (`worldAliases.presetOf`) reads the same
 * table, so the two can never map a word to different paint. Pure.
 */

import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import type { SceneLabels } from '../labels/surface.scene';
import type { Choice } from './ChoiceMenu';
import type { Bindings, ChannelId, MetricId, PresetId } from './overlays';
import { presetOf } from './overlays';

export type ColourId = 'none' | 'changes' | 'tests' | 'risk' | 'agent';

type SceneKey = keyof SceneLabels['scene'];

export interface ColourOption {
    id: ColourId;
    /** The overlay preset it paints with; absent ⇒ the colour channel is turned off. */
    preset?: PresetId;
    label: SceneKey;
    /** The menu row's note. */
    note?: SceneKey;
}

/** In the mockup's order. */
export const COLOUR_OPTIONS: readonly ColourOption[] = [
    { id: 'none', label: 'colourNone' },
    { id: 'changes', preset: 'activity', label: 'colourChanges' },
    { id: 'tests', preset: 'quality', label: 'colourTests' },
    { id: 'risk', preset: 'risk', label: 'colourRisk' },
    { id: 'agent', preset: 'ownership', label: 'colourAgent', note: 'colourAgentSay' },
];

export const colourOption = (id: string): ColourOption | undefined => COLOUR_OPTIONS.find((o) => o.id === id);

/** The choice the bindings are now: None when nothing colours, the option whose preset they are, else null (a custom mix). */
export function colourOf(bindings: Bindings): ColourId | null {
    if (bindings.colour === 'none') return 'none';
    const preset = presetOf(bindings);
    return COLOUR_OPTIONS.find((o) => o.preset !== undefined && o.preset === preset)?.id ?? null;
}

/** The Colour menu's choices in words (`ChoiceMenu`): each option's label and note. */
export function colourChoices(labels: KnowledgeGraphLabels): Choice<ColourId>[] {
    const sc = labels.surface.scene;
    return COLOUR_OPTIONS.map((o) => ({ id: o.id, label: sc[o.label], note: o.note ? sc[o.note] : undefined }));
}

/** The trigger's words: "Colour: Risk", or "Colour: Custom" for a hand-made mix. */
export function colourTrigger(labels: KnowledgeGraphLabels, current: ColourId | null): string {
    const sc = labels.surface.scene;
    const option = current ? colourOption(current) : undefined;
    return fillTemplate(sc.picked, { label: sc.colourLabel, value: option ? sc[option.label] : sc.colourCustom });
}

/** Paints with a choice through the surface's own setters; false when the id is not a choice. */
export function applyColour(id: string, surface: { setPreset(id: PresetId): void; setChannel(channel: ChannelId, metric: MetricId): void }): boolean {
    const option = colourOption(id);
    if (!option) return false;
    if (option.preset) surface.setPreset(option.preset);
    else surface.setChannel('colour', 'none');
    return true;
}
