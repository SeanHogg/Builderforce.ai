import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// @ts-expect-error — plain .mjs guard module, no declaration file.
import { findSecretRouteViolations, SECRET_PARAM_NAMES } from '../../scripts/lib/secretRouteDynamic.mjs';

type Violation = { file: string; problem: string };
const find = (file: string, source: string): Violation[] => findSecretRouteViolations([{ file, source }]);
const DYNAMIC = "export const dynamic = 'force-dynamic';\nexport default function P() { return null; }";

describe('findSecretRouteViolations', () => {
  it('regression: a [token] page without force-dynamic FAILS (a revoked link must not be served from cache)', () => {
    expect(find('sign/[token]/page.tsx', 'export default function P() { return null; }')).toEqual([
      { file: 'sign/[token]/page.tsx', problem: "secret-link route lacks export const dynamic = 'force-dynamic'" },
    ]);
  });

  it('passes a [token] page that is force-dynamic, either quote style', () => {
    expect(find('sign/[token]/page.tsx', DYNAMIC)).toEqual([]);
    expect(find('deal/[token]/page.tsx', 'export const dynamic = "force-dynamic"')).toEqual([]);
  });

  it('regression: a comment that merely mentions force-dynamic does not satisfy the rule', () => {
    expect(find('sign/[token]/page.tsx', "// export const dynamic = 'force-dynamic'\nexport default () => null")).toHaveLength(1);
  });

  it('flags a route handler under a secret segment, and every listed secret param name', () => {
    expect(find('x/[token]/route.ts', 'export async function GET() {}')).toHaveLength(1);
    for (const name of SECRET_PARAM_NAMES) expect(find(`x/[${name}]/page.tsx`, 'export default () => null')).toHaveLength(1);
  });

  it('ignores non-secret segments and non-entry modules (layouts, components)', () => {
    expect(find('blog/[slug]/page.tsx', 'export default () => null')).toEqual([]);
    expect(find('invoice/[reference]/page.tsx', 'export default () => null')).toEqual([]);
    expect(find('sign/[token]/layout.tsx', 'export default () => null')).toEqual([]);
    expect(find('tokens/page.tsx', 'export default () => null')).toEqual([]);
  });
});

describe('check-edge-runtime guard on the real tree (secret routes)', () => {
  it('regression: every page under a secret segment in src/app is force-dynamic', () => {
    const script = resolve(__dirname, '../../scripts/check-edge-runtime.mjs');
    const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
