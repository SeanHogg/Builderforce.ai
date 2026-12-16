// The browser agent worker's pipeline-bench suite (the D1 before-baseline; skipped unless the bench CLI sets PIPELINE_BENCH_OUT).
import { describe, it } from 'vitest';
import { defineBenchSuite } from '@builderforce/pipeline-bench/suite-runner';
import { browserWorkerBenchDriver } from './benchDriver';

defineBenchSuite('browser-worker', () => browserWorkerBenchDriver, { describe, it });
