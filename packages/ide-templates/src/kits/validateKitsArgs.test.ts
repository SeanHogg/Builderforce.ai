import { describe, expect, it } from "vitest";

const load = () => import("../../scripts/validateKitsArgs.mjs");

describe("validate-kits arguments", () => {
  it("parses the flags and defaults", async () => {
    const { parseArgs } = await load();
    expect(parseArgs([])).toEqual({ kit: "all", keep: false, interactive: false, out: undefined });
    expect(parseArgs(["--kit", "web", "--keep", "--interactive", "--out", "dir"])).toEqual({ kit: "web", keep: true, interactive: true, out: "dir" });
  });

  it("regression: an unknown argument or a flag without its value is refused", async () => {
    const { parseArgs } = await load();
    expect(() => parseArgs(["--bogus"])).toThrow("Unknown argument: --bogus");
    expect(() => parseArgs(["--kit"])).toThrow("--kit needs a value");
  });

  it("regression: shellQuote double-quotes a safe argument and refuses shell metacharacters", async () => {
    const { shellQuote } = await load();
    expect(shellQuote("C:\\my kits\\out")).toBe('"C:\\my kits\\out"');
    for (const bad of ['a"b', "a&b", "a|b", "a%b", "a`b", "a$b", "a\nb", "a^b", "a<b", "a>b"]) expect(() => shellQuote(bad)).toThrow(/Unsafe argument/);
  });
});
