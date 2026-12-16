// The workforce surface's pipeline-bench suite (skipped unless the bench CLI sets PIPELINE_BENCH_OUT). See packages/pipeline-bench.
import { describe, it } from 'vitest';
import { defineBenchSuite } from '@builderforce/pipeline-bench/suite-runner';
import { workforceBenchDriver } from './benchDriver';

defineBenchSuite('workforce', () => workforceBenchDriver, { describe, it });
