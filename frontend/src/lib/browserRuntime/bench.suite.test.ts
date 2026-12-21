// The browser agent worker's pipeline-bench suite (skipped unless the bench CLI sets PIPELINE_BENCH_OUT).
import { describe, it } from 'vitest';
import { defineBenchSuite } from '@builderforce/pipeline-bench/suite-runner';
import { browserWorkerPipelineDriver } from './benchDriver';

defineBenchSuite('browser-worker', () => browserWorkerPipelineDriver, { describe, it });
