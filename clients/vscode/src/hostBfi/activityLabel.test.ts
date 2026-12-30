import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", async () => (await import("../knowledge/vscodeL10nMock")).vscodeL10nMock);

import { activityLabel } from "./activityLabel";
import { HOST_BFI_ACTIVITY, type HostBfiActivity } from "./protocol";

const GIB = 1024 ** 3;
const source = { version: "2026.12.31", commit: "aeb2d9bfd90cc5f4" };
const frame = (extra: Partial<HostBfiActivity> = {}): HostBfiActivity => ({ type: HOST_BFI_ACTIVITY, native: true, backend: "cpu", ...extra });

describe("activityLabel", () => {
  it("names the engine's build, how it runs and its backend, as before for a model without experts", () => {
    expect(activityLabel(frame(), source)).toBe("BFI 2026.12.31 · aeb2d9bf · N-API · CPU");
    expect(activityLabel(frame({ native: false, backend: "webgpu" }), source)).toBe("BFI 2026.12.31 · aeb2d9bf · WASM · GPU");
  });

  it("regression: says where a mixture-of-experts model's parts are", () => {
    const paged = { memory: "paged" as const, fileBytes: 40 * GIB, budgetBytes: 10 * GIB };
    expect(activityLabel(frame({ experts: paged }), source)).toMatch(/ · CPU · reads model parts from disk, up to 10\.0 GB of 40\.0 GB in memory$/);
    // A budget larger than the file holds no more than the file.
    expect(activityLabel(frame({ experts: { ...paged, budgetBytes: 60 * GIB } }), source)).toMatch(/up to 40\.0 GB of 40\.0 GB in memory$/);
    expect(activityLabel(frame({ experts: { memory: "resident", fileBytes: 40 * GIB } }), source)).toMatch(/ · CPU · whole model in memory$/);
  });

  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("has its words in bundle.l10n%s.json, translated", (locale) => {
    const bundle = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    for (const english of ["whole model in memory", "reads model parts from disk, up to {0} of {1} in memory"]) {
      const text = bundle[english];
      expect(text, english).toBeTruthy();
      for (const slot of english.match(/\{\d\}/g) ?? []) expect(text).toContain(slot);
      if (locale) expect(text).not.toBe(english);
    }
  });
});
