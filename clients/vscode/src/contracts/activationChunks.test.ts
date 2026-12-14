import type { Metafile } from "esbuild";
import { describe, expect, it } from "vitest";
import { activationChunks } from "../../scripts/hostChunks.mjs";

type Output = Metafile["outputs"][string];
const dependency = (path: string, kind: "import-statement" | "dynamic-import" = "import-statement"): Output["imports"][number] => ({ path, kind });
const output = (...imports: Output["imports"]): Output => ({ imports, exports: [], inputs: {}, bytes: 0 });

describe("activationChunks", () => {
  it("regression: startup evaluates shared modules once, in order, leaving lazy commands and host-provided modules out", () => {
    const graph = {
      "out/host.js": output(dependency("out/models.js"), dependency("out/workspace.js")),
      "out/models.js": output(dependency("out/common.js"), dependency("out/lazy.js", "dynamic-import")),
      "out/workspace.js": output(dependency("out/common.js"), { ...dependency("vscode"), external: true }),
      "out/common.js": output(),
      "out/lazy.js": output(),
    };
    expect(activationChunks(graph, "out/host.js")).toEqual(["common.js", "models.js", "workspace.js", "host.js"]);
  });

  it("regression: cyclic imports enter Node's cache through the original first module", () => {
    const graph = {
      "out/host.js": output(dependency("out/first.js"), dependency("out/after.js")),
      "out/first.js": output(dependency("out/second.js")),
      "out/second.js": output(dependency("out/first.js")),
      "out/after.js": output(),
    };
    expect(activationChunks(graph, "out/host.js")).toEqual(["first.js", "after.js", "host.js"]);
  });
});
