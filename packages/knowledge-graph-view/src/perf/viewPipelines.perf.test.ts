/// <reference types="node" />
/**
 * Profiling harness (a measurement, not a gate): which pure computation of each view blocks the main thread for the
 * real user graph that freezes the UI (see `PERF_STATS`). Skipped unless `KG_PERF=1`.
 *
 *   PowerShell, from this package folder:   $env:KG_PERF='1'; node ../../frontend/node_modules/vitest/vitest.mjs run --config vitest.config.ts src/perf
 *
 * Block 1 times every pure step between "graph arrives" and "first frame" (median of 3 runs + max; idle-step tasks also
 * report their longest single step: over 50 ms locks the screen). The legacy DOM renders (Graph 2D, Mind map) were removed with those components. Output: a sorted table on the console and `last-run.json` here.
 *
 * This harness is DIAGNOSIS: wall-clock milliseconds vary run to run, so it says which step is slow but cannot gate anything.
 * The GATE is the deterministic suite in `./deterministic/` (`deterministic.test.ts`, part of the normal `npm test`): it counts
 * graph reads, wire bytes, React commits and where each compute task ran, identical on every run, asserts the hard invariants
 * (no main-thread compute on a big graph, an index-only wire, worker == in-process results) and ratchets every metric against a
 * committed baseline (`KG_PERF_UPDATE=1` to re-record after an improvement).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LAST_RUN_JSON, LOCK_MS, Recorder, writeReport } from './harness';
import { runModelSteps, type Shared } from './modelSteps';
import { runSceneSteps } from './sceneSteps';
import { runWorkerSteps } from './workerSteps';
import { buildPerfGraph, describeGraph, PERF_STATS, type PerfGraph } from './syntheticGraph';
import { runMindSteps, runSequenceSteps, runTransitSteps } from './viewSteps';

const HOUR = 3_600_000;

describe.skipIf(!process.env.KG_PERF)('view pipelines (KG_PERF=1)', () => {
    let perf: PerfGraph;
    const rec = new Recorder();
    const shared: Shared = {};
    let stats: Record<string, number> = {};

    beforeAll(() => { perf = buildPerfGraph(); stats = describeGraph(perf.graph); });

    it('the synthetic graph has the stats of the real one', () => {
        const s = PERF_STATS;
        expect(stats).toMatchObject({
            nodes: s.nodes, areas: s.areas, files: s.files, missing: s.missing, edges: s.edges, references: s.references, contains: s.contains, coChanged: s.coChanged, links: s.links,
            findings: s.findings, partitionViolation: s.partitionViolation, godModule: s.godModule, brokenLink: s.brokenLink, orphan: s.orphan, unpartitioned: s.unpartitioned,
            outlineFiles: s.outlineFiles, entryPoints: s.entryPoints, unpartitionedPct: 36,
        });
        expect(stats.maxInDegree).toBeGreaterThan(2000); // a few hubs with thousands of in-edges
        expect(perf.graph.stats.truncated).toBe(true);
    });

    it('times every pure step', () => {
        const attempt = (name: string, fn: () => void): void => {
            try { fn(); } catch (error) { rec.unreachable(name, '', String((error as Error)?.message ?? error)); }
        };
        attempt('model layer', () => { runModelSteps(rec, perf, shared); });
        const drawn = shared.visible;
        expect.soft(drawn?.nodes.length).toBe(PERF_STATS.drawnNodes);
        expect.soft(drawn?.edges.length).toBe(PERF_STATS.drawnEdges);
        expect.soft(shared.stations?.stations.length).toBe(PERF_STATS.stations);
        expect.soft(shared.stations?.stations.filter((x) => x.entry).length).toBe(PERF_STATS.stationLayers.entry);
        expect.soft(shared.lines?.lines.length).toBe(8);
        attempt('Graph 2D + 3D scene', () => runSceneSteps(rec, perf, shared));
        attempt('Worker path (main-thread halves)', () => runWorkerSteps(rec, perf, shared));
        attempt('Transit map + Tower map', () => runTransitSteps(rec, perf, shared));
        attempt('Mind map', () => runMindSteps(rec, perf));
        attempt('Sequence', () => runSequenceSteps(rec, shared));
        rec.unreachable('WebGL canvas (GraphScene / Towers / Pipes meshes, three.js)', '3D scene, Towers', 'no WebGL in jsdom: only the pure inputs to the canvas are measured');
    }, HOUR);

    afterAll(() => {
        const rows = [...rec.rows].sort((a, b) => b.median - a.median);
        console.log(`\nKnowledge-graph view pipelines (median of 3, ms; "(!)" = a single step over 50 ms)\n${rec.table()}`);
        const longest = rec.longestSteps();
        console.log(`\nLongest single main-thread step per sliced pipeline / worker half (limit ${LOCK_MS} ms; (!) = over)\n${longest.map((l) => `${String(l.ms).padStart(9)}${l.over ? ' (!)' : '    '}  ${l.step}`).join('\n')}`);
        writeReport({ generatedAt: new Date().toISOString(), node: process.version, graph: stats, steps: rows, longestMainThreadSteps: longest, overBudget: longest.filter((l) => l.over).map((l) => l.step) });
        console.log(`\nwrote ${LAST_RUN_JSON}`);
    });
});
