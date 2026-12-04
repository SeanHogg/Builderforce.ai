import { describe, expect, it } from 'vitest';
import { inputs, scopeIn } from '../fixtures.test-util.js';
import { areaExtractor } from './where/area.js';
import { deployExtractor } from './where/deploy.js';
import { layerExtractor } from './where/layer.js';
import { systemExtractor } from './where/system.js';

const run = async (row: typeof areaExtractor) => { const i = inputs(); return (await row.extract(scopeIn(i.graph), i))[0]!.params; };

describe('where rows', () => {
    it('system', async () => expect(await run(systemExtractor)).toEqual({ system: 'billing' }));
    it('layer', async () => expect(await run(layerExtractor)).toEqual({ layer: 'service' }));
    it('area', async () => expect(await run(areaExtractor)).toEqual({ area: 'billing', neighbours: 'ui' }));
    it('deploy', async () => expect(await run(deployExtractor)).toEqual({ units: 'api (worker)' }));
});
