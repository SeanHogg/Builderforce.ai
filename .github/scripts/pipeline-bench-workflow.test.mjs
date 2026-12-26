import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// No YAML parser is installed in the repo root or .github toolchain, so this reads the workflow as text.
const here = path.dirname(fileURLToPath(import.meta.url));
const workflow = readFileSync(path.join(here, '..', 'workflows', 'pipeline-bench.yml'), 'utf8').replace(/\r\n/g, '\n');

/** The `- ...` step that contains `marker`, up to the next step at the same indent. */
function stepContaining(marker) {
  const at = workflow.indexOf(marker);
  assert.notEqual(at, -1, `${marker} not found`);
  const start = workflow.lastIndexOf('\n      - ', at);
  const next = workflow.indexOf('\n      - ', at);
  return workflow.slice(start, next === -1 ? undefined : next);
}

test('regression: replay budget failures still allow both growth checks to report', () => {
  const step = stepContaining('name: Check registry and fitting transcript growth');
  assert.ok(step.includes('!cancelled()'));
  assert.ok(step.includes('pnpm --dir packages/pipeline-bench bench performance\n'));
  assert.ok(step.includes('node packages/pipeline-bench/bin/fold-growth.mjs "$RUNNER_TEMP/fold-growth.json"'));
  assert.ok(step.includes('bench performance --input "$RUNNER_TEMP/fold-growth.json"'));
  assert.doesNotMatch(step, /continue-on-error|\|\| true/);
});

test('regression: update_baseline is a boolean workflow_dispatch input, default off', () => {
  assert.match(workflow, /\n      update_baseline:\n        description: '[^']+'\n        required: false\n        default: false\n        type: boolean\n/);
});

test('regression: update_baseline passes --update-baseline --triage and is refused outside replay, as cli.ts refuses it', () => {
  const step = stepContaining('name: Run the bench');
  assert.match(step, /BENCH_UPDATE_BASELINE: \$\{\{ inputs\.update_baseline && 'true' \|\| 'false' \}\}/);
  assert.match(step, /\[ "\$BENCH_UPDATE_BASELINE" = true \] && \[ "\$BENCH_MODE" != replay \]; then\n\s+echo "::error::[^"]+"\n\s+exit 1/);
  assert.match(step, /\[ "\$BENCH_UPDATE_BASELINE" = true \] && args\+=\(--update-baseline --triage\)/);
  const refuse = step.indexOf('!= replay');
  const bench = step.indexOf('pnpm run bench');
  assert.ok(refuse !== -1 && bench > refuse, 'the mode check runs before the bench');
  // The rule mirrored is the CLI's own: --update-baseline only with --mode replay.
  const cli = readFileSync(path.join(here, '..', '..', 'packages', 'pipeline-bench', 'src', 'cli.ts'), 'utf8');
  assert.match(cli, /values\["update-baseline"\] && mode !== "replay"/);
});

test('regression: a record run uploads its cassettes even when the run failed', () => {
  const step = stepContaining('name: pipeline-bench-cassettes');
  assert.match(step, /if: \$\{\{ always\(\) && inputs\.mode == 'record' \}\}/);
  for (const excluded of ['*.new', '*.new/**', '*.old', '*.old/**']) {
    assert.ok(step.includes(`!packages/pipeline-bench/cassettes/**/${excluded}`), `${excluded} stays excluded`);
  }
  assert.match(step, /if-no-files-found: error/);
});

test('regression: update_baseline uploads the rewritten baseline.json as pipeline-bench-baseline', () => {
  const step = stepContaining('name: pipeline-bench-baseline');
  assert.match(step, /if: \$\{\{ always\(\) && inputs\.update_baseline && inputs\.mode == 'replay' \}\}/);
  assert.match(step, /path: packages\/pipeline-bench\/baseline\.json/);
  assert.match(step, /if-no-files-found: error/);
});
