import { describe, expect, it } from 'vitest';
import { AGENT_COLOURS, agentColourIndex, agentSwatch, laneColour } from './agentColours';
import { agentLaneColour } from './timelineLanes';

const style = (props: Record<string, string>) => ({ getPropertyValue: (name: string) => props[name] ?? '' });

describe('agent colours are theme tokens only', () => {
    it('regression: the palette holds no literal colour, one --aw-agent-N token per slot', () => {
        expect(AGENT_COLOURS).toHaveLength(7);
        for (const [i, colour] of AGENT_COLOURS.entries()) {
            expect(colour).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
            expect(colour).toBe(`var(--aw-agent-${i})`);
        }
    });

    it('regression: laneColour without a computed style is the agent slot\'s var(--aw-agent-N)', () => {
        expect(laneColour('a')).toBe(`var(--aw-agent-${agentColourIndex('a')})`);
        expect(agentSwatch('a')).toEqual({ '--c': laneColour('a') });
    });

    it('regression: a canvas reading resolves the token through the computed style', () => {
        const slot = `--aw-agent-${agentColourIndex('a')}`;
        expect(laneColour('a', style({ [slot]: ' rgb(4, 5, 6) ' }))).toBe('rgb(4, 5, 6)');
        expect(agentLaneColour('a', style({ [slot]: 'rgb(4, 5, 6)' }))).toBe('rgb(4, 5, 6)');
    });
});
