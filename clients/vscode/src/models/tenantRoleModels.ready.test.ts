import { afterEach, describe, expect, it, vi } from "vitest";
import type { LocalModel } from "@seanhogg/builderforce-local-inference";
import { decideTenantStageModel } from "./tenantRoleModels";
import { installTenantModelRows, type TenantModelRows } from "./tenantModelRows";
import type { TenantRoutingEntry } from "./tenantRouting";

// The live poster requires the extension host.
vi.mock("../hostBfi/ownModelSpanPoster", () => ({ postOwnModelSpan: vi.fn() }));

/** The editor's own `isReady` (the default deps) over the installed rows: one pass over the models per list, not per candidate. */
let uninstall: (() => void) | undefined;
afterEach(() => uninstall?.());

const refOf = (i: number): string => `local/bfi/tenant-a${i}`;

/** `n` promoted code models, listed in order; `ready` says which are on disk. `reads` counts how often a model's `ref` is read. */
function install(n: number, ready: (i: number) => boolean) {
  const reads = { ref: 0 };
  const list = (isReady: (i: number) => boolean) =>
    Array.from({ length: n }, (_, i) => ({
      get ref() {
        reads.ref += 1;
        return refOf(i);
      },
      state: isReady(i) ? "ready" : "downloadable",
    })) as unknown as LocalModel[];
  const routing: TenantRoutingEntry[] = Array.from({ length: n }, (_, i) => ({ ref: refOf(i), artifactId: `a${i}`, roles: ["code"], promoted: true }));
  let models = list(ready);
  uninstall = installTenantModelRows({ rows: () => [], localModels: () => models, routing: () => routing } as unknown as TenantModelRows);
  return { reads, refresh: (next: (i: number) => boolean) => void (models = list(next)) };
}

describe("the editor's ready lookup", () => {
  it.each([10, 100, 1_000])("regression: %i candidates read each model once, and a second decision reads none", (n) => {
    const { reads } = install(n, () => true);
    expect(decideTenantStageModel("code", undefined)).toBe(refOf(0));
    expect(reads.ref).toBe(n);
    decideTenantStageModel("code", undefined);
    expect(reads.ref).toBe(n);
  });

  it("only the ready model takes the stage, and a refreshed list is looked up afresh", () => {
    const { refresh } = install(5, (i) => i === 3);
    expect(decideTenantStageModel("code", undefined)).toBe(refOf(3));
    refresh((i) => i === 1);
    expect(decideTenantStageModel("code", undefined)).toBe(refOf(1));
  });
});
