/**
 * scan-codebase `--all`: one child scan per top-level directory (plus one for the root's own files), `jobs` at a time, each
 * with NODE_OPTIONS=--max-old-space-size=8192, merged into ONE findings.json + summary.md. Exits the process when done.
 */
import { scanExit } from '../../packages/agent-tools/src/scan/node/index.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SKIP_DIRS } from './skipDirs.mjs';
import { mergeParts, renderSummary } from './scanCodebaseSummary.mjs';

/** The directories `--all` scans: every non-skipped top-level directory, plus '.' (the root's own files). */
export function topLevelUnits(root) {
  const dirs = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.isSymbolicLink() && !SKIP_DIRS.skips(e.name, root))
    .map((e) => e.name)
    .sort();
  return ['.', ...dirs];
}

function runChild({ script, root, profile, maxBytes, only }, top, partOut) {
  const args = [
    ...process.execArgv, script,
    '--root', root, '--out', partOut, '--top', top, '--profile', profile, '--max-bytes', String(maxBytes), '--only', only,
  ];
  return new Promise((resolveChild) => {
    const child = spawn(process.execPath, args, {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=8192`.trim() },
    });
    child.on('error', (error) => { console.error(`scan-codebase: ${top}: ${error.message}`); resolveChild({ top, code: 1 }); });
    child.on('close', (code) => resolveChild({ top, code: code ?? 1 }));
  });
}

/**
 * @param {{ script: string, root: string, out: string, profile: string, maxBytes: number, only: string, jobs: string, started: number }} options
 *   `script` is scan-codebase.mjs's own path (each child re-runs it with `--top`).
 */
export async function scanAll(options) {
  const { root, out, maxBytes, started } = options;
  const units = topLevelUnits(root);
  const jobs = Math.max(1, Number(options.jobs) || 1);
  const queue = [...units];
  const results = [];
  const worker = async () => {
    for (let top = queue.shift(); top !== undefined; top = queue.shift()) {
      const partOut = join(out, 'parts', top === '.' ? '_root' : top);
      const result = await runChild(options, top, partOut);
      console.error(`scan-codebase: ${top} done (exit ${result.code})`);
      results.push({ ...result, partOut });
    }
  };
  await Promise.all(Array.from({ length: Math.min(jobs, units.length) }, worker));
  const parts = [];
  const failed = [];
  for (const r of results.sort((a, b) => (a.top < b.top ? -1 : 1))) {
    try {
      parts.push({
        top: r.top,
        findings: JSON.parse(readFileSync(join(r.partOut, 'findings.json'), 'utf8')),
        meta: JSON.parse(readFileSync(join(r.partOut, 'meta.json'), 'utf8')),
      });
    } catch (error) {
      failed.push(`${r.top}: no readable output (${error instanceof Error ? error.message : String(error)})`);
    }
    if (r.code !== 0 && !failed.some((f) => f.startsWith(`${r.top}:`))) failed.push(`${r.top}: exit ${r.code}`);
  }
  const merged = mergeParts(parts);
  for (const f of failed) merged.analyzerStatus.push({ analyzer: 'scan-all', status: 'crashed', detail: f });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'findings.json'), JSON.stringify(merged.findings, null, 1));
  writeFileSync(join(out, 'summary.md'), renderSummary({ ...merged, root, maxBytes, seconds, note: `merged from ${parts.length} parts (${units.length} top-level units); cross-directory duplicates are not detected in --all mode` }));
  console.log(`scan-codebase --all: ${merged.filesScanned} files, ${merged.findings.length} findings in ${seconds}s -> ${out}`);
  for (const a of merged.analyzerStatus) console.log(`  ${a.analyzer}: ${a.status}`);
  process.exit(scanExit(merged, options));
}
