import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  l10n: { t: (s: string, ...args: unknown[]) => s.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) },
}));
import { scanText } from "./scanLabels";

describe("scanLabels", () => {
  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("resolves every scan sentence in %s", locale => {
    const source = readFileSync(new URL("./scanLabels.ts", import.meta.url), "utf8");
    const catalog = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8"));
    const keys = [...source.matchAll(/\bt\("([^"]+)"/g)].map(match => match[1]!);
    expect(keys.length).toBeGreaterThan(10);
    for (const key of keys) expect(catalog[key], key).toBeTruthy();
  });

  it("words the sentences the shared scan reply shapes", () => {
    const text = scanText();
    expect(text.eslintMissing("web")).toBe("ESLint is not installed for web.");
    expect(text.eslintTimeout("web", 300)).toBe("ESLint did not finish within 300 s in web.");
    expect(text.unavailable("x")).toBe("Unavailable: x");
    expect(text.coverageBranches("c", 1, 2)).toBe("c · covered branches 1/2");
  });
});
