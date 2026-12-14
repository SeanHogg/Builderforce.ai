import { expect, it } from 'vitest';
import { createStepLagMeter } from '../../test-integration/perfStepLag';

it('regression: a step ending with a synchronous block records that stall in the same step', async () => {
  const meter = createStepLagMeter(false);
  try {
    await meter.measure('synchronous work', async () => {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 80);
    });
    expect(meter.rows[0]?.maxMs).toBeGreaterThanOrEqual(60);
  } finally {
    meter.dispose();
  }
});
