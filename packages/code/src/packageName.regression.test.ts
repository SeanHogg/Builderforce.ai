import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("builderforce-code package identity", () => {
  it("regression: builderforce-code is a private @builderforce source package", () => {
    const pkg = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { name: string; private?: boolean };
    expect(pkg.name).toBe("@builderforce/code");
    expect(pkg.private).toBe(true);
  });
});
