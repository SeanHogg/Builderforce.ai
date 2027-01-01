import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACTION_ICONS } from "./dom.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** Read as text: importing the registry is what this view must not do. */
const REGISTRY = readFileSync(path.resolve(HERE, "../../design-system/src/icons/lineIcons.ts"), "utf8");

describe("the controls' own icon data", () => {
  it("regression: draws the design system's icons, path for path", () => {
    for (const [name, d] of Object.entries(ACTION_ICONS)) expect(REGISTRY, name).toContain(`'${name}': '<path d="${d}"/>'`);
  });
});
