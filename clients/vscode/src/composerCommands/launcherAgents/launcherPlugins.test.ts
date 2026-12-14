import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { WORKFORCE_CONTROL_CSS as WORLD_CSS } from "@builderforce/agent-world";

vi.mock("vscode", () => ({ l10n: { t: (message: string) => message }, env: { language: "en" } }));

import { AGENTS_PLUGIN_FILE, launcherPlugins } from "./launcherPlugins";

describe("launcherPlugins", () => {
  it("hands the launcher the agents bundle, the world's stylesheet and the localized config", () => {
    const read = vi.fn(() => "export async function activate() {}");
    const [plugin, ...rest] = launcherPlugins("/ext/out/bfwc", () => undefined, read);
    expect(rest).toEqual([]);
    expect(read).toHaveBeenCalledWith(path.join("/ext/out/bfwc", AGENTS_PLUGIN_FILE));
    expect(plugin).toMatchObject({ id: "agents", module: "export async function activate() {}", style: WORLD_CSS, config: { tab: "Agents" } });
  });

  it("launches without the world, and says so, when the bundle is not in the build", () => {
    const log = vi.fn();
    expect(launcherPlugins("/ext/out/bfwc", log, () => { throw new Error("ENOENT"); })).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("ENOENT"));
  });
});
