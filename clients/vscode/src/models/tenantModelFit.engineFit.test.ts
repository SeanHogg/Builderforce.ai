import { describe, expect, it, vi } from "vitest";
import { tenantCatalogRows, type EngineFitReport, type LocalDeviceSupport } from "@seanhogg/builderforce-local-inference";
import { createTenantModelJudge } from "./tenantModelJudge";
import { tenantModelFit } from "./tenantModelFit";

/** A tenant's models judged by the engine's header-derived plan of their files
 *  (`LocalCpuSupport.fitReports`), with the row's pre-download estimate as the fallback where
 *  the engine has no `fit`. */
const GIB = 1024 ** 3;
const REF = "local/bfi/tenant-m1";

/** A 20 GiB file: the estimate (twice the weights) is 40 GiB, over this PC's 32 GiB. */
const artifact = { id: "m1", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: 20 * GIB }] };
const [row] = tenantCatalogRows([artifact]);
const listingOf = () => ({ rows: [row!], manifests: new Map(), routingFacts: [{ ref: REF, artifactId: "m1", roles: ["code"], promoted: true }] });

const plan = (over: Partial<EngineFitReport> = {}): EngineFitReport => ({
  device: "cpu",
  architecture: "qwen3",
  kvDtype: "f32",
  fits: true,
  needBytes: 15 * GIB,
  budgetBytes: 16 * GIB,
  contextTokens: 30_000,
  breakdown: { weightsBytes: 12 * GIB, kvCacheBytes: 2 * GIB, recurrentStateBytes: 0, workingSetBytes: GIB, stepBytes: 0 },
  ...over,
});

/** A PC with 32 GiB whose engine read fit plans of the files it was given. */
function device(fitReports?: Readonly<Record<string, EngineFitReport>>): LocalDeviceSupport {
  return {
    supported: false,
    f16: false,
    maxBufferBytes: 0,
    backends: {
      cpu: {
        supported: true,
        simd: true,
        threads: 8,
        kvBudgetBytes: GIB,
        maxMemoryBytes: 16 * GIB,
        deviceMemoryBytes: 32 * GIB,
        architectures: ["qwen3"],
        ...(fitReports ? { fitReports } : {}),
      },
    },
  };
}

function judge(support: LocalDeviceSupport | undefined, status: "absent" | "ready" = "ready") {
  return createTenantModelJudge({ status: async () => status, ...(support ? { support: async () => support } : {}), loadable: ["qwen3"], report: vi.fn() });
}

describe("tenant models judged by the engine's header-derived plan", () => {
  it("the file's plan fits where the row's estimate refuses: the model routes", async () => {
    // The estimate refuses (a 40 GiB floor over the 32 GiB device); the file's plan takes 15 GiB.
    const fitting = plan();
    expect(tenantModelFit(row!, device({ [REF]: fitting }))).toEqual({ fits: true, backend: "cpu", engineFit: fitting });
    const standing = await judge(device({ [REF]: fitting }))(listingOf(), true);
    expect(standing.models[0]).toMatchObject({ ref: REF, state: "ready" });
    expect(standing.routing.map((entry) => entry.ref)).toEqual([REF]);
  });

  it("the file's plan refuses where the row's estimate would fit: nothing routes or downloads", async () => {
    const small = tenantCatalogRows([{ ...artifact, files: [{ path: "model.gguf", bytes: GIB }] }])[0]!;
    const refused = plan({ fits: false, needBytes: 20 * GIB, detail: "20 bytes over this host's 16 for the CPU backend" });
    const standing = await createTenantModelJudge({
      status: async () => "ready" as const,
      support: async () => device({ [small.ref]: refused }),
      loadable: ["qwen3"],
      report: vi.fn(),
    })({ rows: [small], manifests: new Map(), routingFacts: [{ ref: small.ref, artifactId: "m1", roles: ["code"], promoted: true }] }, true);
    expect(standing.models[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
    expect(standing.routing).toEqual([]);
  });

  it("a model that is not downloaded is downloadable by the file's plan of an earlier listing, or offered where no plan exists", async () => {
    const fitting = plan({ needBytes: 15 * GIB });
    const withPlan = await judge(device({ [REF]: fitting }), "absent")(listingOf(), true);
    expect(withPlan.models[0]).toMatchObject({ state: "downloadable" });
    // The engine predates `fit`: the estimate decides, and it refuses this 20 GiB file.
    expect(tenantModelFit(row!, device())).toEqual({ fits: false, reason: "memory_insufficient" });
    const estimated = await judge(device(), "absent")(listingOf(), true);
    expect(estimated.models[0]).toMatchObject({ state: "unsupported", reason: "memory_insufficient" });
    expect(estimated.routing).toEqual([]);
    // And with no engine answer at all the row is offered, as before.
    const silent = await judge(undefined, "absent")(listingOf(), true);
    expect(silent.models[0]).toMatchObject({ state: "downloadable" });
  });

  it("two loaded models are judged by their own plans, independently", async () => {
    // A second model whose estimate fits (1 GiB file) but whose plan refuses, beside m1's
    // estimate-refused, plan-fitting one: each row takes its own report's answer.
    const second = tenantCatalogRows([{ id: "m2", format: "gguf", architecture: "qwen3", files: [{ path: "model.gguf", bytes: GIB }] }])[0]!;
    const fitting = plan();
    const refused = plan({ fits: false, needBytes: 20 * GIB, detail: "20 bytes over this host's 16 for the CPU backend" });
    const standing = await createTenantModelJudge({
      status: async () => "ready" as const,
      support: async () => device({ [REF]: fitting, [second.ref]: refused }),
      loadable: ["qwen3"],
      report: vi.fn(),
    })({
      rows: [row!, second],
      manifests: new Map(),
      routingFacts: [
        { ref: REF, artifactId: "m1", roles: ["code"], promoted: true },
        { ref: second.ref, artifactId: "m2", roles: ["code"], promoted: true },
      ],
    }, true);
    expect(standing.models[0]).toMatchObject({ ref: REF, state: "ready" });
    expect(standing.models[1]).toMatchObject({ ref: second.ref, state: "unsupported", reason: "memory_insufficient" });
    expect(standing.routing.map((entry) => entry.ref)).toEqual([REF]);
  });
});
