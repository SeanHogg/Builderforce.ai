// The cloud surface's pipeline-bench suite (skipped unless the bench CLI sets PIPELINE_BENCH_OUT). See packages/pipeline-bench.
import { describe, it, vi } from 'vitest';

vi.mock('../../infrastructure/database/connection', async (original) => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));

import { defineBenchSuite } from '@builderforce/pipeline-bench/suite-runner';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { cloudBenchDriver } from './benchDriver';

defineBenchSuite('cloud', () => cloudBenchDriver(benchDatabase), { describe, it });
