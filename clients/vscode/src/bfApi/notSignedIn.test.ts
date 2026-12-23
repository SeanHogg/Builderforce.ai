import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => `(l10n) ${message}` } }));

import { notSignedInError } from "./notSignedIn";

describe("notSignedInError", () => {
  it("is the person's sentence, through the editor's l10n", () => {
    expect(notSignedInError().message).toBe("(l10n) You're not signed in to BuilderForce.");
  });

  it("regression: no BuilderForce client throws the old English sentinel any more — ONE convention, the shared helper", () => {
    const dirs = [new URL("./", import.meta.url), new URL("../platform/", import.meta.url)];
    for (const dir of dirs) {
      for (const name of readdirSync(dir).filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))) {
        expect(readFileSync(new URL(name, dir), "utf8"), name).not.toMatch(/new Error\(\s*["']not signed in["']\s*\)/);
      }
    }
  });
});
