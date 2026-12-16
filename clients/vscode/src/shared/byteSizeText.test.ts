import { describe, expect, it, vi } from "vitest";

const FRENCH: Record<string, string> = { "{0} B": "{0} o", "{0} KB": "{0} Ko", "{0} MB": "{0} Mo", "{0} GB": "{0} Go", "{0} TB": "{0} To" };
let bundle: Record<string, string> = {};

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...args: unknown[]) => (bundle[m] ?? m).replace(/\{(\d+)\}/g, (_x, i: string) => String(args[Number(i)])) },
}));

const { byteSizeText } = await import("./byteSizeText");

describe("regression: one byte format everywhere (2026-12-16) — byteSizeText", () => {
  it("reads by the shared byte rule", () => {
    bundle = {};
    expect(byteSizeText(312)).toBe("312 B");
    expect(byteSizeText(2048)).toBe("2.0 KB");
    expect(byteSizeText(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(byteSizeText(2 * 1024 ** 3)).toBe("2.0 GB");
    expect(byteSizeText(1024 ** 4)).toBe("1.0 TB");
    expect(byteSizeText(Number.NaN)).toBe("0 B");
  });

  it("takes each unit word from the editor's language", () => {
    bundle = FRENCH;
    expect(byteSizeText(312)).toBe("312 o");
    expect(byteSizeText(2048)).toBe("2.0 Ko");
    expect(byteSizeText(1024 ** 4)).toBe("1.0 To");
  });
});
