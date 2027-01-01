import { describe, expect, it } from 'vitest';
import { Color } from 'three';
import { AGENT_COLOUR_SLOTS } from '@builderforce/agent-world/stage';
import { AVATAR_BODY } from '@builderforce/stage3d/stage';
import { AGENT_SLOT_TONES, AGENT_TONES, WORLD_TOKENS, type WorldColors } from '../../scene/themeTokens';
import { agentToken } from '../../viewSpec/timelineLanes';
import { agentColourIndex } from '../../viewSpec/agentColours';
import { figureColour, figurePartColours, figureTone } from './figureColours';

const IDS = ['chat:1', 'child:-1', 'child:2', 'writer', 'researcher', 'gh:dana', 'a', 'b', 'c', 'd', 'e', 'f', 'g'];
const world = Object.fromEntries(AGENT_TONES.map((tone, i) => [tone, `rgb(${10 * i}, 0, 0)`])) as unknown as WorldColors;

describe('figure colours', () => {
    it('regression: an agent\'s figure and its timeline lane resolve to the same --stage-agent-N slot', () => {
        for (const id of IDS) {
            expect(WORLD_TOKENS[figureTone(id)][0]).toBe(agentToken(id));
            expect(AGENT_SLOT_TONES.indexOf(figureTone(id))).toBe(agentColourIndex(id));
        }
    });

    it('regression: an agent of an area stands, and has its lane, in the area\'s colour', () => {
        for (const [id, token] of [['cto-t1', '--stage-make'], ['designer-t1', '--stage-idea'], ['seat:growth', '--stage-reach']] as const) {
            expect(WORLD_TOKENS[figureTone(id)][0]).toBe(token);
            expect(agentToken(id)).toBe(token);
        }
        expect(AGENT_SLOT_TONES.map((tone) => WORLD_TOKENS[tone][0])).toEqual(AGENT_COLOUR_SLOTS.map(({ token }) => token));
    });

    it('reads the colour from the world tones, the same for the same agent', () => {
        expect(figureColour('writer', world)).toBe(world[figureTone('writer')]);
        expect(figureColour('writer', world)).toBe(figureColour('writer', world));
    });

    it('shades one colour per body part: a lighter head, darker eyes, the torso at the tone', () => {
        const parts = figurePartColours('#4c8dff');
        expect(parts).toHaveLength(AVATAR_BODY.length);
        const tone = new Color('#4c8dff'), torso = parts[AVATAR_BODY.findIndex(p => p.joint === 'root')]!;
        const head = parts[AVATAR_BODY.findIndex(p => p.part === 'head')]!, eye = parts[AVATAR_BODY.findIndex(p => p.part === 'eye')]!;
        expect(torso.equals(tone)).toBe(true);
        expect(head.getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(tone.getHSL({ h: 0, s: 0, l: 0 }).l);
        expect(eye.r + eye.g + eye.b).toBeLessThan(tone.r + tone.g + tone.b);
    });

    it('draws a sub-agent lighter and a dimmed agent toward the background', () => {
        const top = figurePartColours('#4c8dff')[3]!, sub = figurePartColours('#4c8dff', { sub: true })[3]!;
        expect(sub.getHSL({ h: 0, s: 0, l: 0 }).l).toBeGreaterThan(top.getHSL({ h: 0, s: 0, l: 0 }).l);
        const faded = figurePartColours('#4c8dff', { fade: 1, bg: '#ffffff' })[3]!;
        expect(faded.equals(new Color('#ffffff'))).toBe(true);
    });
});
