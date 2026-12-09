import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { launchScope } from "./launchScope";
import type { ComposerWorkspacePort } from "@builderforce/composer-commands";

const BASE = path.resolve(path.parse(process.cwd()).root, "bf-launch-scope");
const ROOT = path.join(BASE, "b");
const HOME = path.join(BASE, "home");

/** A port over a fixed folder list; `links` maps a path to the real path its links resolve to. */
const portOver = (links: Record<string, string> = {}): ComposerWorkspacePort =>
  ({
    folders: () => [{ name: "b", path: ROOT }],
    realPath: async (file: string) => links[file] ?? file,
  }) as unknown as ComposerWorkspacePort;

describe("launchScope containment", () => {
  it("regression: the folder itself and a directory inside it are inside", async () => {
    expect((await launchScope(portOver(), ROOT, HOME)).scope).toBe("inside");
    expect((await launchScope(portOver(), path.join(ROOT, "app", "web"), HOME)).scope).toBe("inside");
  });

  it("regression: a ../ escape is outside", async () => {
    expect((await launchScope(portOver(), path.join(ROOT, "..", "other"), HOME)).scope).toBe("outside");
  });

  it("regression: a prefix-sibling (b vs bc) is outside", async () => {
    expect((await launchScope(portOver(), path.join(BASE, "bc"), HOME)).scope).toBe("outside");
  });

  it("regression: a link inside the folder that resolves elsewhere is judged by its real path", async () => {
    const link = path.join(ROOT, "link");
    const real = path.join(BASE, "elsewhere");
    expect((await launchScope(portOver({ [link]: real }), link, HOME)).scope).toBe("outside");
  });

  it("regression: the file-system root is never launchable", async () => {
    const fsRoot = path.parse(BASE).root;
    expect((await launchScope(portOver(), fsRoot, HOME)).scope).toBe("root");
  });
});
