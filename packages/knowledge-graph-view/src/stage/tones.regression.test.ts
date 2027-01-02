/** regression: the tones of meshes never lengthen the floor plates' uniform. */
import { expect, it } from 'vitest';
import { LAND_TOKENS } from '../scene/landTokens';
import { WORLD_TOKENS, type WorldTone } from '../scene/themeTokens';
import { WORLD_TONE_ORDER } from './tones';

it('regression: no tone of the island is in the uniform of the floor plates, and every site and agent is', () => {
    const order: readonly WorldTone[] = WORLD_TONE_ORDER;
    for (const tone of Object.keys(LAND_TOKENS)) {
        expect(Object.keys(WORLD_TOKENS), tone).toContain(tone);
        expect(order, tone).not.toContain(tone);
    }
    expect(order).toEqual(expect.arrayContaining(['site1', 'site6', 'agent1', 'agent7']));
});
