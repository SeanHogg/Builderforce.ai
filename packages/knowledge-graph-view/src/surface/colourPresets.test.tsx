// @vitest-environment jsdom
/** The world HUD's Colour menu (mockup `COLOURS`, M:2032, 3520): None / Changes / Tests / Risk / Agent, each a preset, and its "Colour: {current}" trigger. */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { presetOf as worldPresetOf } from '../viewSpec/worldAliases';
import { ChoiceMenu } from './ChoiceMenu';
import { applyColour, COLOUR_OPTIONS, colourChoices, colourOf, colourTrigger } from './colourPresets';
import { PRESETS, setChannel } from './overlays';

describe('the Colour choices', () => {
    it('regression: are the mockup\'s five, in its order, each painting with its preset', () => {
        expect(COLOUR_OPTIONS.map((o) => o.id)).toEqual(['none', 'changes', 'tests', 'risk', 'agent']);
        expect(COLOUR_OPTIONS.map((o) => L.surface.scene[o.label])).toEqual(['None', 'Changes', 'Tests', 'Risk', 'Agent']);
        expect(Object.fromEntries(COLOUR_OPTIONS.map((o) => [o.id, o.preset]))).toEqual({
            none: undefined, changes: 'activity', tests: 'quality', risk: 'risk', agent: 'ownership',
        });
    });

    it('regression: the colour: go-to target reads the same table', () => {
        for (const o of COLOUR_OPTIONS) expect(worldPresetOf(o.id), o.id).toBe(o.preset);
        expect(worldPresetOf('vibes')).toBeUndefined();
    });

    it('reads the current choice off the bindings: None when nothing colours, the preset\'s choice, or null for a hand-made mix', () => {
        expect(colourOf(PRESETS.risk)).toBe('risk');
        expect(colourOf(PRESETS.activity)).toBe('changes');
        expect(colourOf(PRESETS.quality)).toBe('tests');
        expect(colourOf(PRESETS.ownership)).toBe('agent');
        expect(colourOf(setChannel(PRESETS.risk, 'colour', 'none'))).toBe('none');
        expect(colourOf(setChannel(PRESETS.risk, 'size', 'churn'))).toBeNull();
    });

    it('paints a choice through the surface\'s own setters', () => {
        const surface = { setPreset: vi.fn(), setChannel: vi.fn() };
        expect(applyColour('tests', surface)).toBe(true);
        expect(surface.setPreset).toHaveBeenCalledWith('quality');
        expect(applyColour('none', surface)).toBe(true);
        expect(surface.setChannel).toHaveBeenCalledWith('colour', 'none');
        expect(applyColour('vibes', surface)).toBe(false);
    });

    it('regression: the trigger reads "Colour: {current}", and "Custom" for a hand-made mix', () => {
        expect(colourTrigger(L, 'risk')).toBe('Colour: Risk');
        expect(colourTrigger(L, 'none')).toBe('Colour: None');
        expect(colourTrigger(L, null)).toBe('Colour: Custom');
        render(<ChoiceMenu name="colour" label="Colour by" heading="Colour by" trigger={colourTrigger(L, 'changes')} options={colourChoices(L)} current="changes" onPick={vi.fn()} />);
        expect(screen.getByTestId('kg-colour-by').textContent).toContain('Colour: Changes');
    });

    it('regression: the Colour and Height menus are ONE data-driven ChoiceMenu: heading, choices with notes, the current marked, a pick closes', () => {
        const onPick = vi.fn();
        render(<ChoiceMenu name="colour" label="Colour by" heading="Colour by" trigger={colourTrigger(L, 'risk')} options={colourChoices(L)} current="risk" onPick={onPick} />);
        const details = screen.getByTestId('kg-colour-by') as HTMLDetailsElement;
        act(() => { details.open = true; details.dispatchEvent(new Event('toggle')); });
        expect(screen.getByText('Colour by').tagName).toBe('H6');
        expect(screen.getByTestId('kg-colour-risk').getAttribute('aria-current')).toBe('true');
        expect(screen.getByTestId('kg-colour-agent').textContent).toContain(L.surface.scene.colourAgentSay);
        fireEvent.click(screen.getByTestId('kg-colour-tests'));
        expect(onPick).toHaveBeenCalledWith('tests');
        expect(screen.queryByRole('menu')).toBeNull();
    });
});
