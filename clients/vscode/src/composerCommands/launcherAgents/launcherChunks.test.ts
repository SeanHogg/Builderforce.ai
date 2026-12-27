import { mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createLocalLauncher } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { expect, it, vi } from "vitest";
import { launcherPlugins } from "./launcherPlugins";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => message }, env: { language: "en" } }));

it("serves only this build's registered chunks, on demand and without activating them", async () => {
  const root = mkdtempSync(join(tmpdir(), "bf-launcher-assets-"));
  const dir = join(root, "plugins");
  try {
    mkdirSync(dir);
    const name = "agents-1234ABCD.js";
    const source = "export const lazy = true";
    writeFileSync(join(dir, "agents.js"), 'export async function activate() { await import("./' + name + '") }');
    writeFileSync(join(dir, "agents.json"), JSON.stringify({ chunks: [name] }));
    const plugins = launcherPlugins(root, () => {});
    expect(plugins.map(plugin => plugin.id)).toEqual(["agents"]);
    const launcher = await createLocalLauncher({ projectDir: root, plugins, tls: false, manifestText: '{"name":"test","version":1}' });
    try {
      // A missing file during registration proves the loader waits for the HTTP request.
      writeFileSync(join(dir, name), source);
      writeFileSync(join(dir, "agents-OLD12345.js"), "stale");
      const asset = (file: string) => fetch(new URL("/launcher/plugins/" + file, launcher.url));
      const response = await asset(name);
      expect(response.headers.get("content-type")).toContain("javascript");
      expect(await response.text()).toBe(source);
      for (const file of ["agents-OLD12345.js", "agents.json", name + ".map"]) expect((await asset(file)).status).toBe(404);
    } finally {
      await launcher.close();
    }
    writeFileSync(join(dir, "agents.json"), JSON.stringify({ chunks: ["../agents-1234ABCD.js"] }));
    expect(launcherPlugins(root, () => {})).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

const dir = resolve(__dirname, "../../../out/bfwc/plugins");
const manifest = join(dir, "agents.json");
it.skipIf(!statSync(join(dir, "agents.js"), { throwIfNoEntry: false }))("budgets the entire static import graph and checks all split assets", () => {
  const { startup, chunks } = JSON.parse(readFileSync(manifest, "utf8")) as { startup: string[]; chunks: string[] };
  expect(startup).toContain("agents.js");
  expect(startup.reduce((total, name) => total + statSync(join(dir, name)).size, 0)).toBeLessThanOrEqual(600 * 1024);
  const [plugin] = launcherPlugins(resolve(dir, ".."), () => {});
  expect([...plugin!.chunks!.keys()]).toEqual(chunks);
  for (const name of chunks) expect(statSync(join(dir, name)).isFile()).toBe(true);
  expect(chunks.some(name => !startup.includes(name))).toBe(true);
});
