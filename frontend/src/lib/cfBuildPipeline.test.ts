import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const frontend = join(__dirname, '../..');
// Windows checkouts may carry CRLF; the assertions below match on `\n`.
const read = (...parts: string[]) => readFileSync(join(frontend, ...parts), 'utf8').replace(/\r\n/g, '\n');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
const release = read('../.github/workflows/release.yml');
const wrangler = read('wrangler.toml');

describe('OpenNext build and deploy pipeline', () => {
  it("regression: wrangler.toml [assets] sets html_handling and not_found_handling to 'none' (OpenNext's ensureAssetsConfig rejects anything else)", () => {
    const assets = wrangler.slice(wrangler.indexOf('[assets]'), wrangler.indexOf('[[routes]]'));
    expect(assets).toMatch(/^html_handling = "none"$/m);
    expect(assets).toMatch(/^not_found_handling = "none"$/m);
    expect(assets).toMatch(/^run_worker_first = \[/m);
    expect(assets).toMatch(/^binding = "ASSETS"$/m);
  });

  it('regression: cf-build:bundle clears .wrangler/bundle before writing, so stale files cannot inflate check-worker-size', () => {
    const script = pkg.scripts['cf-build:bundle']!;
    expect(script.indexOf("rmSync('.wrangler/bundle'")).toBeGreaterThan(-1);
    expect(script.indexOf('node scripts/prepare-worker-maps.mjs')).toBeGreaterThan(script.indexOf('wrangler deploy --dry-run'));
    expect(script.indexOf('rmSync')).toBeLessThan(script.indexOf('wrangler deploy --dry-run'));
  });

  it('regression: cf-deploy builds with cf-build and deploys the pre-bundled output, as CI does', () => {
    expect(pkg.scripts['cf-deploy']).toBe('pnpm run cf-build && pnpm run cf-deploy:bundle');
    expect(pkg.scripts['cf-deploy:bundle']).toBe('wrangler deploy --no-bundle .wrangler/bundle/worker.js');
  });

  it('regression: the deploy job ships the artifact bundle with a lockfile-pinned wrangler, never a global unpinned install', () => {
    const deploy = release.slice(release.indexOf('  deploy-frontend:'), release.indexOf('  deploy-help-gate:'));
    expect(deploy).not.toMatch(/npm install --global wrangler/);
    expect(deploy).toContain('name: frontend-worker-bundle');
    expect(deploy).toContain('pnpm-lock.yaml');
    expect(deploy).toMatch(/wrangler@\$\{WRANGLER_VERSION\}" deploy --no-bundle \.wrangler\/bundle\/worker\.js --var "GIT_SHA:/);
    expect(release).toMatch(/name: frontend-worker-bundle\n\s+path: frontend\/\.wrangler\/bundle/);
  });

  it('regression: the offline smoke asserts the 404 rewrite and a /health commit equal to the GIT_SHA passed to wrangler dev', () => {
    expect(release).toContain('wrangler dev --local --port 8788 --var "GIT_SHA:${smoke_sha}"');
    expect(release).toContain('/some-unknown-slug-zz9/x /zz9-unknown-slug');
    expect(release).toContain('expected 404');
    expect(release).toContain('"$health_commit" = "$smoke_sha"');
  });
});
