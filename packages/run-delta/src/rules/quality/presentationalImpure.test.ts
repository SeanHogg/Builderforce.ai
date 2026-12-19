import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../../contract.js';
import { computeRunDelta } from '../../engine/computeRunDelta.js';
import { DEFAULT_REGISTRIES } from '../../registry/defaults.js';
import { defaultDimensionRegistry } from '../../registry/dimensions.js';
import { withOverrides } from '../../registry/overrides.js';
import { fixture, type Files } from '../../testing/fixturePorts.js';
import { globPredicate } from '../support/pathGlobs.js';

async function run(before: Files, after: Files, overrides?: unknown): Promise<RunDelta> {
    const { registries } = withOverrides(DEFAULT_REGISTRIES, overrides);
    const { input, ports } = fixture(before, after);
    return computeRunDelta(input, defaultDimensionRegistry(registries), ports);
}
const introduced = (d: RunDelta) =>
    d.dimensions.flatMap((x) => x.findings).filter((f) => f.ruleId === 'presentational-impure' && f.lineage === 'introduced');

const CARD = 'src/components/cards/UserCard.tsx';
const IMPURE = [
    "import { useContext } from 'react';",
    "import { getUser } from '../../api/users';",
    "import type { Session } from '../../lib/apiClient';",
    "import { useCartStore } from '../../stores/cart';",
    'export function UserCard({ id }: { id: string }) {',
    '  const theme = useContext(ThemeContext);',
    '  const items = useCartStore((s) => s.items);',
    '  fetch(`/u/${id}`);',
    '  return <div>{theme}{items.length}</div>;',
    '}',
].join('\n');

describe('presentational-impure', () => {
    it('regression: flags context, a store hook, fetch and an api import in a presentational component', async () => {
        const d = await run({ [CARD]: 'export {};\n' }, { [CARD]: IMPURE });
        expect(introduced(d).map((f) => f.params['reads']).sort()).toEqual(['../../api/users', 'fetch', 'useCartStore', 'useContext']);
        expect(introduced(d).every((f) => f.severity === 'warn' && f.dimension === 'ilities.flexibility')).toBe(true);
    });

    it('regression: a pure component that only takes props is not flagged; a type-only client import never counts', async () => {
        const pure = "import type { Session } from '../../lib/apiClient';\nexport function UserCard({ name }: { name: string }) { return <b>{name}</b>; }\n";
        expect(introduced(await run({ [CARD]: 'export {};\n' }, { [CARD]: pure }))).toEqual([]);
    });

    it('regression: containers, layers, providers and hook files are excluded; so are files outside components', async () => {
        const files = ['src/components/cards/UserCardContainer.tsx', 'src/components/cards/CartLayer.tsx', 'src/components/ThemeProvider.tsx',
            'src/components/cards/useUser.tsx', 'src/pages/Home.tsx', 'src/components/cards/UserCard.test.tsx'];
        const before = Object.fromEntries(files.map((f) => [f, 'export {};\n']));
        const after = Object.fromEntries(files.map((f) => [f, IMPURE]));
        expect(introduced(await run(before, after))).toEqual([]);
    });

    it('regression: ratchet — a context read already on the before side is not introduced', async () => {
        const d = await run({ [CARD]: IMPURE }, { [CARD]: `${IMPURE}\nexport const x = 1;\n` });
        expect(introduced(d)).toEqual([]);
    });

    it('regression: delta.json adds a call pattern and drops an unsafe one', async () => {
        const src = 'export function A() { const q = useQuery(k); return <i>{q}</i>; }\n';
        expect(introduced(await run({ [CARD]: 'export {};\n' }, { [CARD]: src }))).toEqual([]);
        expect(introduced(await run({ [CARD]: 'export {};\n' }, { [CARD]: src }, { presentational: { calls: ['useQuery'] } }))).toHaveLength(1);
        const { dropped } = withOverrides(DEFAULT_REGISTRIES, { presentational: { calls: ['(a+)+'], include: 'x' } });
        expect(dropped).toEqual(['invalid:presentational.include', 'unsafe-regex:presentational.nested-quantifier']);
    });

    it('globPredicate: include minus exclude, case-sensitive, basename for slash-free globs', () => {
        const isPresentational = globPredicate(DEFAULT_REGISTRIES.presentational);
        expect(isPresentational('a/components/x/UserCard.tsx')).toBe(true);
        expect(isPresentational('a/components/x/useCard.tsx')).toBe(false);
        expect(isPresentational('a\\components\\x\\Card.tsx')).toBe(true);
        expect(isPresentational('a/pages/Card.tsx')).toBe(false);
    });
});
