import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clearedLint, type LintScan } from "@builderforce/composer-commands";

const files = (messages: string[]): LintScan => ({
  files: [{ filePath: "app.ts", messages: messages.map((message, line) => ({ ruleId: "lint-rule", message, line })) }],
});

describe("composer scan", () => {
  it("regression: counts repeated findings separately and ignores line shifts", () => {
    expect(clearedLint(files(["x", "x", "y"]), files(["y", "x"]))).toBe(1);
  });
  it("regression: never counts a failed check or missing file as a repair", () => {
    expect(clearedLint(files(["x"]), { error: "config" })).toBeUndefined();
    expect(clearedLint(files(["x"]), { files: [] })).toBe(0);
    expect(clearedLint(files(["x"]), { files: [{ filePath: "app.ts", messages: [{ fatal: true, ruleId: null, message: "parse error" }] }] })).toBe(0);
  });
  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("resolves scan messages in %s", locale => {
    const source = readFileSync(new URL("./scan.ts", import.meta.url), "utf8");
    const catalog = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8"));
    for (const match of source.matchAll(/l10n\.t\("([^"]+)"/g)) expect(catalog[match[1]!]).toBeTruthy();
  });
});
