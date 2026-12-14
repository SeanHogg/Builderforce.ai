import * as path from "node:path";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { hostChunkFiles, hostChunkOptions } from "../../scripts/hostChunks.mjs";

describe("the installed CommonJS host chunks", () => {
  it("regression: the manifest loads only startup dependencies and a lazy command sees the same live state", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "bf-host-chunks-"));
    try {
      const out = path.join(dir, "out");
      mkdirSync(path.join(dir, "src"));
      writeFileSync(path.join(dir, "src/shared.ts"), "export const state = { commands: 0 };");
      writeFileSync(path.join(dir, "src/command.ts"), [
        "import { state } from './shared';",
        "export default function invoke() { state.commands++; }",
      ].join("\n"));
      writeFileSync(path.join(dir, "src/extension.ts"), [
        "import { state } from './shared';",
        "export { state };",
        "export async function readAsset(url: string) { return (await import(url)).default; }",
        "export async function invoke() { const command = await import('./command'); command.default(); }",
      ].join("\n"));
      await build({
        ...hostChunkOptions({ absWorkingDir: dir, outfile: path.join(out, "extension.js"), bundle: true, platform: "node", target: "node20" }),
        entryPoints: { "host-runtime": "src/extension.ts", "host-command": "src/command.ts" },
        logLevel: "silent",
      });
      const order = JSON.parse(readFileSync(path.join(out, "host-startup.json"), "utf8")) as string[];
      expect(order.at(-1)).toBe("host-runtime.js");
      expect(order).not.toContain("host-command.js");
      expect(hostChunkFiles(out).map(file => path.basename(file))).toContain("host-command.js");
      const load = createRequire(path.join(dir, "host.cjs"));
      for (const name of order) load(path.join(out, name));
      expect(load.cache[load.resolve(path.join(out, "host-command.js"))]).toBeUndefined();
      const runtime = load(path.join(out, "host-runtime.js")) as { state: { commands: number }; invoke(): Promise<void>; readAsset(url: string): Promise<string> };
      expect(runtime.state.commands).toBe(0);
      await runtime.invoke();
      expect(runtime.state.commands).toBe(1);
      const asset = path.join(out, "native-asset.mjs");
      writeFileSync(asset, "export default await Promise.resolve('native');");
      expect(await runtime.readAsset(pathToFileURL(asset).href)).toBe("native");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
