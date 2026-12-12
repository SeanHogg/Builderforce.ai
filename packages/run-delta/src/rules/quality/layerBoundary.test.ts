import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../../contract.js';
import { computeRunDelta } from '../../engine/computeRunDelta.js';
import { DEFAULT_REGISTRIES } from '../../registry/defaults.js';
import { defaultDimensionRegistry } from '../../registry/dimensions.js';
import { withOverrides } from '../../registry/overrides.js';
import { fixture, type Files } from '../../testing/fixturePorts.js';
import { resolveRelative } from '../support/testedModules.js';

const LAYERS = [
    { name: 'presentation', include: '^api/src/presentation/', forbid: ['pg', 'node:fs'], mayImport: ['presentation', 'application'] },
    { name: 'application', include: '^api/src/application/' },
    { name: 'infrastructure', include: '^api/src/infrastructure/' },
];

async function run(before: Files, after: Files, layers: unknown = LAYERS): Promise<RunDelta> {
    const { registries } = withOverrides(DEFAULT_REGISTRIES, { layers });
    const { input, ports } = fixture(before, after);
    return computeRunDelta(input, defaultDimensionRegistry(registries), ports);
}
const introduced = (d: RunDelta) =>
    d.dimensions.flatMap((x) => x.findings).filter((f) => f.ruleId === 'layer-boundary' && f.lineage === 'introduced');

const CTRL = 'api/src/presentation/ctrl.ts';

describe('layer-boundary', () => {
    it('flags a forbidden module and a relative import of a layer mayImport does not list', async () => {
        const d = await run(
            { [CTRL]: 'export {};\n' },
            { [CTRL]: "import { Pool } from 'pg';\nimport { repo } from '../infrastructure/repo.js';\nimport { svc } from '../application/svc.js';\nexport { Pool, repo, svc };\n" },
        );
        expect(introduced(d).map((f) => f.params['imports']).sort()).toEqual(['infrastructure', 'pg']);
        expect(introduced(d).every((f) => f.severity === 'warn')).toBe(true);
    });

    it('ignores type-only imports, including multi-line clauses', async () => {
        const d = await run({ [CTRL]: 'export {};\n' }, { [CTRL]: "import type {\n  Repo,\n} from '../infrastructure/repo.js';\nexport type { Repo };\n" });
        expect(introduced(d)).toEqual([]);
    });

    it('ratchet: a violation present before the run is not introduced', async () => {
        const src = "import { repo } from '../infrastructure/repo.js';\nexport { repo };\n";
        const d = await run({ [CTRL]: src }, { [CTRL]: `${src}export const x = 1;\n` });
        expect(introduced(d)).toEqual([]);
    });

    it('is skipped without declared layers', async () => {
        const d = await run({ [CTRL]: 'export {};\n' }, { [CTRL]: "import { Pool } from 'pg';\n" }, []);
        expect(introduced(d)).toEqual([]);
    });

    it('resolves relative specifiers without node:path', () => {
        expect(resolveRelative('a/b/c.ts', '../d/e.js')).toBe('a/d/e.js');
        expect(resolveRelative('a/c.ts', './x')).toBe('a/x');
    });
});

describe('layers overrides', () => {
    it('keeps valid entries, drops unsafe regexes and invalid entries', () => {
        const { registries, dropped } = withOverrides(DEFAULT_REGISTRIES, {
            layers: [
                { name: 'ui', include: '^src/ui/', mayImport: ['ui'] },
                { name: 'bad', include: '(a+)+' },
                { name: 'no include' },
                { name: 'core', include: '^src/core/', forbid: [1] },
            ],
        });
        expect(registries.layers).toEqual([{ name: 'ui', include: '^src/ui/', mayImport: ['ui'] }]);
        expect(dropped).toEqual(['invalid:layers.2', 'invalid:layers.3', 'unsafe-regex:layers.bad']);
    });

    it('defaults to no layers', () => {
        expect(DEFAULT_REGISTRIES.layers).toEqual([]);
    });
});
