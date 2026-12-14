/**
 * The measured performance gate, run INSIDE the extension host of a real VS Code that opened a large NON-git workspace
 * (`runTests.ts` generates it: ~40k files across `node_modules` and other ecosystems' dependency folders, ~2k sources).
 *
 * The gate exists because the 2026-12-13 incidents shipped with no test measuring heap or stalls: a knowledge plan walked ~64,300
 * files of such a workspace (8.4 s, ~1.9 GB host heap, VS Code crashed with 0xE0000008 three times), the tokenizer and lexical index
 * stalled the host while typing, a 157 MB journal made commits take seconds.
 *
 * It measures in-process (the suite IS the host): the event loop through `monitorEventLoopDelay` (the same seam as
 * `run/stallMonitor.ts`, `reviewHostLag.startHostLag`) and `process.memoryUsage().heapUsed` every 250 ms, drives the real commands the
 * extension registers, idles 30 s, then judges every number against `perf-baseline.json` (the path arrives in `BF_PERF_BASELINE`).
 * One phase types while a run's checkpoints commit through the real durable store (`perfTypingDuringRun.ts`, `typingDuringRunP99Ms`).
 * The typing budgets read their own windows; the whole run (`eventLoopOverallP99Ms`, `eventLoopMaxStallMs`) and the activation and
 * scan steps (`activationMaxStallMs`, `scanStepP99Ms`, `scanMaxStallMs`, `perfStepBudgets.ts`) are gated too, so no stall hides.
 * The table of measured vs budget is ALWAYS printed; a failing run throws with it, so the release job fails before the VSIX is published.
 */

import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PERF_ENTRY } from './perfInstall';
import { ACTIVATE_STEP, HEAP_SAMPLE_MS, type instrumentActivation } from './perfActivationProbe';
import * as vscode from 'vscode';
import type { ComposerOutcome } from '@seanhogg/builderforce-brain-embedded/composerCommands';
import { startHostLag } from '../src/knowledge/review/reviewHostLag';
import { type createStepLagMeter, formatStepLagTable } from './perfStepLag';
import { idleGrowthBytes } from '../src/diagnostics/heapPeakSampler';
import { failedBudgets, formatBudgetTable, judgeBudgets, medianOfRepetitions, parsePerfBaseline, type BudgetName } from '../src/diagnostics/perfBaseline';
import { CHECKPOINTS_DURING_RUN, TYPED_LINES_DURING_RUN, typeDuringRun } from './perfTypingDuringRun';
import { worstStepLag } from '../src/diagnostics/perfStepBudgets';

const EXTENSION_ID = 'builderforce.builderforce-ai';
const RUN_COMPOSER_COMMAND = 'builderforce.workspace.runComposerCommand';
const TYPED_MESSAGES = 200;
const TYPING_GAP_MS = 5;
/** Lines typed before measuring, so cold-start compilation (JIT, first regex builds) is not charged to the typing p99. */
const TYPING_WARMUP_LINES = 20;
/** The typing phase is measured this many times; `eventLoopP99Ms` is the median of the repetitions' p99. */
const TYPING_REPETITIONS = 3;
const IDLE_MS = 30_000;
/** Quiet time after activation in which a background walk would show itself (the old startup scan began within seconds). */
const AUTOMATIC_SETTLE_MS = 20_000;
const WALK_COUNT_COMMAND = 'builderforce.diagnostics.walkCount';
const walkCount = async (): Promise<number> => Number(await vscode.commands.executeCommand(WALK_COUNT_COMMAND));
/** One scenario command may take this long before it is reported as not finished (the run goes on; the heap and loop numbers still count). */
const STEP_TIMEOUT_MS = 90_000;
const MB = 1048576;
/** The person's explicit scan commands (step 3); `scanStepP99Ms` / `scanMaxStallMs` are their worst p99 / max block. */
const SCAN_STEPS = ['builderforce.rescanCodebase', `${RUN_COMPOSER_COMMAND} /scan`, 'builderforce.openKnowledgeGraph'] as const;


interface StepResult { name: string; ok: boolean; ms: number; error?: string }

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function withTimeout<T>(work: Thenable<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(work),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} did not finish within ${ms} ms`)), ms); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Runs one scenario step; a failure is RECORDED with its message (printed in the report), never swallowed. */
async function step(stepLag: ReturnType<typeof createStepLagMeter>, results: StepResult[], name: string, work: () => Thenable<unknown>): Promise<void> {
  const started = Date.now();
  try {
    await stepLag.measure(name, () => withTimeout(work(), STEP_TIMEOUT_MS, name));
    results.push({ name, ok: true, ms: Date.now() - started });
  } catch (error) {
    results.push({ name, ok: false, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function runPerfScenario(): Promise<void> {
  const baselinePath = process.env.BF_PERF_BASELINE;
  assert.ok(baselinePath, 'BF_PERF_BASELINE (the path of perf-baseline.json) was not passed by the launcher');
  const baseline = parsePerfBaseline(readFileSync(baselinePath, 'utf8'));
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'the perf scenario needs the generated workspace to be open');
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  assert.ok(extension, `extension ${EXTENSION_ID} is not installed in this host`);

  // VS Code may have started onStartupFinished before this suite ran. Its perf entry wrapped
  // require(realMain) and activate(realContext) in this same process in either ordering.
  await extension.activate();
  assert.equal(extension.isActive, true, 'activation did not finish');
  const probe = require(join(extension.extensionPath, PERF_ENTRY)) as ReturnType<typeof instrumentActivation>;
  const { lag, heap, stepLag, activationMs } = probe.measurements();
  const typingLag = startHostLag();
  const typingP99Ms: number[] = [];
  const typingRunLag = startHostLag();
  const typingDuringRunP99Ms: number[] = [];
  const steps: StepResult[] = [];
  const idleSamples: number[] = [];
  try {
    // 2. NOTHING walks the workspace on its own: not activation, not opening the chat, not typing, not idle. The walk count of the
    //    editor's one directory source (`builderforce.diagnostics.walkCount`) must still be 0 after all of them.
    await sleep(AUTOMATIC_SETTLE_MS);
    await step(stepLag, steps, 'builderforce.openBrain', () => vscode.commands.executeCommand('builderforce.openBrain'));
    //    The typing phase is what `eventLoopP99Ms` guards, so ONLY it feeds that budget: after a short warmup (cold start / JIT),
    //    it is typed TYPING_REPETITIONS times, each with a fresh histogram, and the budget is judged on the MEDIAN p99.
    await step(stepLag, steps, `${TYPED_MESSAGES} composer input lines x${TYPING_REPETITIONS}`, async () => {
      const typeLines = async (count: number): Promise<void> => {
        for (let i = 0; i < count; i++) {
          await vscode.commands.executeCommand(RUN_COMPOSER_COMMAND, `typing sample ${i}`);
          await sleep(TYPING_GAP_MS);
        }
      };
      await typeLines(TYPING_WARMUP_LINES);
      for (let repetition = 0; repetition < TYPING_REPETITIONS; repetition++) {
        typingLag.reset();
        await typeLines(TYPED_MESSAGES);
        typingP99Ms.push(typingLag.read()?.p99Ms ?? Number.NaN);
      }
    });
    //    Typing while a run commits its ~11 KB checkpoints through the real store (`typingDuringRunP99Ms`, the 2026-12-13
    //    slow-commit incident): the same lines, ~60 commits landing between them, judged on the median of the repetitions.
    await step(stepLag, steps, `${TYPED_LINES_DURING_RUN} composer input lines with ${CHECKPOINTS_DURING_RUN} run-checkpoint commits x${TYPING_REPETITIONS}`, async () => {
      for (let repetition = 0; repetition < TYPING_REPETITIONS; repetition++) {
        await typeDuringRun({
          typeLine: async (i) => { await vscode.commands.executeCommand(RUN_COMPOSER_COMMAND, `typing during run ${i}`); },
          gap: () => sleep(TYPING_GAP_MS),
          startMeasuring: () => typingRunLag.reset(),
          stopMeasuring: () => { typingDuringRunP99Ms.push(typingRunLag.read()?.p99Ms ?? Number.NaN); },
        }, repetition);
      }
    });
    heap.sample();
    const automaticWalks = await walkCount();
    assert.equal(automaticWalks, 0, `${automaticWalks} workspace walk(s) started with no scan requested (activation, chat open, typing, idle): the extension must never scan on its own`);

    // 3. The person's scan, through the commands the extension registers: the explicit actions that DO walk.
    const [rescanStep, scanCommandStep, graphStep] = SCAN_STEPS;
    await step(stepLag, steps, rescanStep, () => vscode.commands.executeCommand('builderforce.rescanCodebase'));
    const walksAfterRescan = await walkCount();
    assert.ok(walksAfterRescan > automaticWalks, 'explicit rescan did not start a knowledge walk');
    const mapFile = vscode.Uri.joinPath(folder.uri, '.builderforce', 'project-map.md');
    const map = Buffer.from(await vscode.workspace.fs.readFile(mapFile)).toString('utf8');
    assert.match(map, /src\/\s+g0\//, 'rescan did not publish the generated workspace tree');
    await step(stepLag, steps, scanCommandStep, async () => {
      const result = await vscode.commands.executeCommand<ComposerOutcome>(RUN_COMPOSER_COMMAND, '/scan');
      assert.ok(result?.handled && result.reply.kind === 'text', 'the composer did not handle /scan');
      assert.notEqual(result.reply.tone, 'error', result.reply.lines.join('\n'));
    });
    heap.sample();
    const walksAfterScan = await walkCount();
    assert.ok(walksAfterScan > walksAfterRescan, '/scan did not start a knowledge walk');
    await step(stepLag, steps, graphStep, () => vscode.commands.executeCommand('builderforce.openKnowledgeGraph'));
    assert.equal(await walkCount(), walksAfterScan, 'opening the saved graph must not start a workspace walk');

    // 4. Idle: the work the scan started settles, and whatever still grows is a leak. No further walk may begin by itself.
    const idleEnds = Date.now() + IDLE_MS;
    while (Date.now() < idleEnds) {
      await sleep(HEAP_SAMPLE_MS);
      idleSamples.push(heap.sample());
    }
    const walksAfterIdle = await walkCount();
    assert.equal(walksAfterIdle, walksAfterScan, `${walksAfterIdle - walksAfterScan} workspace walk(s) started by themselves after the scan finished`);

    assert.ok(steps.every((result) => result.ok), `one or more commands failed:\n${report(steps)}`);
  } catch (error) {
    // The budget check below may throw too; the scenario's own failure must still reach the log.
    console.error('perf scenario aborted before its measurements finished:', error);
    throw error;
  } finally {
    heap.stop();
    const read = lag.read();
    lag.stop();
    typingLag.stop();
    typingRunLag.stop();
    const measured: Partial<Record<BudgetName, number>> = {
      hostHeapPeakMB: heap.peakBytes() / MB,
      hostHeapIdleGrowthMB: idleGrowthBytes(idleSamples) / MB,
      // Median of the per-repetition typing p99s; NaN (typing never ran to the end) fails, as missing evidence must.
      eventLoopP99Ms: medianOfRepetitions(typingP99Ms.length === TYPING_REPETITIONS ? typingP99Ms : []),
      // The same median, for the typing that ran while checkpoints committed; NaN (a repetition did not finish) fails.
      typingDuringRunP99Ms: medianOfRepetitions(typingDuringRunP99Ms.length === TYPING_REPETITIONS ? typingDuringRunP99Ms : []),
      eventLoopMaxStallMs: read?.maxMs ?? Number.NaN,
      activationMs,
      // The whole-run p99 (35370b479 moved eventLoopP99Ms to typing only; this keeps activation, the scans and idle gated)
      // and the per-step budgets, so a stall outside the typing window still fails the release. A missing step is NaN: a fail.
      eventLoopOverallP99Ms: read?.p99Ms ?? Number.NaN,
      activationMaxStallMs: worstStepLag(stepLag.rows, [ACTIVATE_STEP], 'maxMs'),
      scanStepP99Ms: worstStepLag(stepLag.rows, SCAN_STEPS, 'p99Ms'),
      scanMaxStallMs: worstStepLag(stepLag.rows, SCAN_STEPS, 'maxMs'),
    };
    const rows = judgeBudgets(baseline, measured);
    const table = formatBudgetTable(rows);
    console.log(`\nPERF BASELINE (workspace ${folder.uri.fsPath})\n${table}\n${report(steps)}\n\nEVENT-LOOP DELAY PER STEP\n${formatStepLagTable(stepLag.rows)}\n`);
    stepLag.dispose();
    const failed = failedBudgets(rows);
    if (failed.length > 0) {
      throw new Error(`performance baseline exceeded:\n${table}\n${failed.map((row) => `- ${row.name}: ${baseline.budgets[row.name].why}`).join('\n')}`);
    }
  }
}

function report(steps: readonly StepResult[]): string {
  return steps.map((s) => `  step ${s.ok ? 'ok  ' : 'FAIL'} ${s.name} (${s.ms} ms)${s.error ? `: ${s.error}` : ''}`).join('\n');
}
