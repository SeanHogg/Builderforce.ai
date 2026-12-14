import { expect, it } from "vitest";
import { startHostLag } from "./reviewHostLag";

it("regression: no samples yield no measurement and fractional milliseconds survive the gate", () => {
  let count = 0;
  const lag = startHostLag(() => ({
    enable: () => true, disable: () => true, get count() { return count; },
    max: 200_400_000, mean: 20_100_000, percentile: () => 80_400_000,
  }));
  expect(lag.read()).toBeUndefined();
  count = 1;
  expect(lag.read()).toEqual({ maxMs: 200.4, p99Ms: 80.4, meanMs: 20.1 });
  lag.stop();
});
