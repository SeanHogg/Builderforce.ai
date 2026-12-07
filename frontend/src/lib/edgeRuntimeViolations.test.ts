import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// @ts-expect-error — plain .mjs guard module, no declaration file.
import { findEdgeRuntimeViolations, ROUTE_MODULE } from '../../scripts/lib/edgeRuntimeViolations.mjs';

type Violation = { file: string; problem: string };

describe('ROUTE_MODULE', () => {
  it.each(['opengraph-image.tsx', 'twitter-image.tsx', 'icon.tsx', 'apple-icon.tsx', 'sitemap.ts', 'robots.ts', 'manifest.ts', 'global-error.tsx', 'page.tsx', 'route.ts'])(
    'regression: scans %s (metadata-file route modules were skipped before)',
    (name) => {
      expect(ROUTE_MODULE.test(name)).toBe(true);
    },
  );

  it('does not scan tests or helpers', () => {
    expect(ROUTE_MODULE.test('robots.test.ts')).toBe(false);
    expect(ROUTE_MODULE.test('helpers.ts')).toBe(false);
  });
});
const find = (source: string): Violation[] => findEdgeRuntimeViolations([{ file: 'x/page.tsx', source }]);

describe('findEdgeRuntimeViolations', () => {
  it("regression: a route declaring runtime = 'edge' now FAILS (OpenNext runs Node.js)", () => {
    expect(find("export const runtime = 'edge';\nexport default function P() { return null; }")).toEqual([
      { file: 'x/page.tsx', problem: "declares runtime = 'edge'" },
    ]);
    expect(find('export const runtime = "edge"')).toHaveLength(1);
  });

  it('regression: a dynamic route with no runtime export passes (it used to be required)', () => {
    expect(find("import { getTranslations } from 'next-intl/server';\nexport default async function P() { return null; }")).toEqual([]);
  });

  it("allows runtime = 'nodejs' and ignores a comment that merely mentions the old rule", () => {
    expect(find("export const runtime = 'nodejs';")).toEqual([]);
    expect(find("// export const runtime = 'edge' was removed with next-on-pages\n/* runtime = 'edge' */")).toEqual([]);
  });
});

describe('check-edge-runtime guard on the real tree', () => {
  it("regression: no src/app route module declares runtime = 'edge'", () => {
    const script = resolve(__dirname, '../../scripts/check-edge-runtime.mjs');
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
