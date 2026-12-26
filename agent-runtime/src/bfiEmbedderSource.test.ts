import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bfiEmbedderResolve, BFI_EMBEDDER_SOURCE } from "../scripts/bfiEmbedderSource.ts";
import { BFI_EMBEDDER_MODULE } from "./agents/knowledge/index/bfiEmbedderModule.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("bfiEmbedderResolve: the embedder ships inside the CLI", () => {
  it("regression: brain-embedded, which npm does not have, is no installed dependency", () => {
    const manifest = JSON.parse(read("../package.json")) as Record<string, Record<string, string> | undefined>;
    for (const field of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      expect(Object.keys(manifest[field] ?? {})).not.toContain("@seanhogg/builderforce-brain-embedded");
    }
  });

  it("maps the embedder's name, and nothing else, to its source file", () => {
    const { handler } = bfiEmbedderResolve().resolveId;
    expect(handler(BFI_EMBEDDER_MODULE)).toBe(BFI_EMBEDDER_SOURCE);
    expect(handler("@seanhogg/builderforce-brain-embedded")).toBeNull();
  });

  it("regression: tsdown.config.ts registers the plugin in the base config every build gets", () => {
    const source = read("../tsdown.config.ts");
    expect(source).toMatch(/import \{ bfiEmbedderResolve \} from "\.\/scripts\/bfiEmbedderSource\.ts";/);
    const base = source.slice(source.indexOf("const base = {"), source.indexOf("} satisfies UserConfig;"));
    expect(base).toMatch(/^\s*plugins: \[[^\]]*\bbfiEmbedderResolve\(\)/m);
    expect(source).toContain("configs.map((config) => ({ ...config, plugins: [base.plugins, record] }))");
  });

  it("the runtime imports it by a literal name, which a bundler can follow", () => {
    expect(read("./agents/knowledge/index/onPremEmbedder.ts")).toContain(`import("${BFI_EMBEDDER_MODULE}")`);
  });

  it("the mapped source exports a working createBfiEmbedder", async () => {
    const { createBfiEmbedder } = await import("@seanhogg/builderforce-brain-embedded/bfi");
    const embedder = createBfiEmbedder({
      loadBfi: async () => ({}),
      store: { status: async () => "absent", open: async () => { throw new Error("never opened"); } },
      model: "no-such-model",
    });
    await expect(embedder.embed(["text"])).rejects.toThrow("not in the local model catalog");
    embedder.dispose();
  });
});
