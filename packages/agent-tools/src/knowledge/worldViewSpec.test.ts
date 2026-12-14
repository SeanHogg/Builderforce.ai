import { expect, it } from 'vitest';
import { parseViewSpec } from './viewSpec.js';

it('regression: World and saved transit intents resolve to the same camera while Mind map stays distinct', () => {
    const intent = { title: 'workspace', pieces: [], view: 'transit' };
    expect(parseViewSpec({ ...intent, view: 'world' })).toEqual(intent);
    expect(parseViewSpec(intent)).toEqual(intent);
    expect(parseViewSpec({ ...intent, view: 'map' })?.view).toBe('map');
});
