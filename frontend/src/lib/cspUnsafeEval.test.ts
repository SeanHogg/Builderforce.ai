import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NOTEBOOK_WORKER_URL } from './canvasNotebook';

/**
 * SEC-G019: `'unsafe-eval'` leaves the main origin's production CSP. The two isolated
 * workers are served same-origin with their own CSP, from
 * `public/_headers` in production (the asset layer never runs the Worker for it) and from
 * next.config.js headers() in `next dev`, whose rules come from scripts/securityHeaders.cjs.
 */
const requireFromHere = createRequire(import.meta.url);
const frontendRoot = resolve(__dirname, '../..');

interface HeaderRule { source: string; headers: Array<{ key: string; value: string }> }

async function headerRules(): Promise<HeaderRule[]> {
  // The rules next.config.js headers() spreads in, read without loading next.config.js (next-intl's
  // native watcher cannot load in a vitest worker). Same `isDev` input next.config.js passes.
  const { securityHeaderRules } = requireFromHere('../../scripts/securityHeaders.cjs');
  return securityHeaderRules({ isDev: process.env.NODE_ENV === 'development' });
}

function csp(rule: HeaderRule | undefined): string | undefined {
  return rule?.headers.find((header) => header.key === 'Content-Security-Policy')?.value;
}

/** `script-src 'self' x y` → ["'self'", 'x', 'y'] for the named directive. */
function directive(policy: string, name: string): string[] {
  const found = policy.split(';').map((part) => part.trim().split(/\s+/)).find(([head]) => head === name);
  return found ? found.slice(1) : [];
}

/** The `_headers` block for one exact path: its header lines, `Name: value`. */
function headersFileBlock(path: string): string[] {
  const lines = readFileSync(resolve(frontendRoot, 'public/_headers'), 'utf8').split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === path);
  if (start < 0) return [];
  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!/^\s+\S/.test(line)) break;
    block.push(line.trim());
  }
  return block;
}

const matches = (source: string, path: string) => new RegExp(`^${source}$`).test(path);

describe('SEC-G019: no unsafe-eval on the main origin', () => {
  it("regression: the production main-origin script-src has no 'unsafe-eval' and keeps 'wasm-unsafe-eval'", async () => {
    // vitest runs with NODE_ENV=test, i.e. not `next dev`: this is the shipped policy.
    const page = (await headerRules()).find((rule) => csp(rule)?.includes("default-src 'self'"));
    const scriptSrc = directive(csp(page) ?? '', 'script-src');
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toContain("'wasm-unsafe-eval'");
    // The page still admits the same-origin worker script itself.
    expect(directive(csp(page) ?? '', 'worker-src')).toContain("'self'");
  });

  it('regression: the page CSP rule does not also land on the notebook worker (two CSPs are both enforced)', async () => {
    const page = (await headerRules()).find((rule) => csp(rule)?.includes("default-src 'self'"));
    expect(page).toBeDefined();
    expect(matches(page!.source, NOTEBOOK_WORKER_URL)).toBe(false);
    expect(matches(page!.source, '/dashboard')).toBe(true);
  });

  it('regression: near-miss paths of the notebook worker still get the page CSP (only the exact file is excluded)', async () => {
    const page = (await headerRules()).find((rule) => csp(rule)?.includes("default-src 'self'"));
    expect(page).toBeDefined();
    expect(matches(page!.source, '/workers/notebook-worker.js')).toBe(false);
    expect(matches(page!.source, '/workers/notebook-workerX')).toBe(true);
    expect(matches(page!.source, '/workers/notebook-worker.js.map')).toBe(true);
  });

  it("regression: the notebook worker path gets its own CSP with 'unsafe-eval' and nothing broader", async () => {
    const worker = (await headerRules()).find((rule) => rule.source === NOTEBOOK_WORKER_URL);
    const policy = csp(worker) ?? '';
    expect(directive(policy, 'default-src')).toEqual(["'none'"]);
    expect(directive(policy, 'script-src')).toEqual(["'unsafe-eval'"]);
    expect(policy.split(';').map((part) => part.trim().split(/\s+/)[0])).toEqual(['default-src', 'script-src']);
  });

  it('regression: the offline training worker disallows network and dynamic code at its exact URL only', async () => {
    const rules = await headerRules();
    const path = '/workers/model-training.js';
    const page = rules.find(rule => csp(rule)?.includes("default-src 'self'"));
    expect(matches(page!.source, path)).toBe(false);
    expect(matches(page!.source, path + '.map')).toBe(true);
    expect(matches(page!.source, path.replace('.js', 'Xjs'))).toBe(true);
    const workerPolicy = csp(rules.find(rule => rule.source === path));
    expect(workerPolicy).toBe("default-src 'none'");
    expect(headersFileBlock(path)).toContain('Content-Security-Policy: ' + workerPolicy);
  });

  it('regression: public/_headers serves matching production policies only for the two isolated workers', async () => {
    const worker = (await headerRules()).find((rule) => rule.source === NOTEBOOK_WORKER_URL);
    expect(headersFileBlock(NOTEBOOK_WORKER_URL)).toContain(`Content-Security-Policy: ${csp(worker)}`);
    const text = readFileSync(resolve(frontendRoot, 'public/_headers'), 'utf8');
    const cspLines = text.split(/\r?\n/).filter((line) => /^\s+Content-Security-Policy:/.test(line));
    expect(cspLines).toHaveLength(2);
  });

  it('regression: the worker URL names a real file under public/', () => {
    expect(NOTEBOOK_WORKER_URL.startsWith('/')).toBe(true);
    expect(existsSync(resolve(frontendRoot, `public${NOTEBOOK_WORKER_URL}`))).toBe(true);
  });
});
