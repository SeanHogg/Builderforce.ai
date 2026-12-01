import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { admitLaunchManifest } from "./admitLaunchManifest";

it("pins the admitted canonical manifest even when a different legacy file exists", async () => {
  const projectDir = await mkdtemp(join(tmpdir(), "launch-manifest-"));
  try {
    const text = JSON.stringify({ version: 1, egress: ["https://esm.sh"] });
    await mkdir(join(projectDir, ".builderforce"));
    await writeFile(join(projectDir, ".builderforce/builderforce.json"), text);
    await writeFile(join(projectDir, "builderforce.json"), JSON.stringify({ version: 1, egress: ["*"] }));
    expect((await admitLaunchManifest({ projectDir })).manifestText).toBe(text);
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
});

it.each([
  [{ egress: ["https://ungranted.example"] }, "egress.0"],
  [{ egress: "*" }, "egress"],
  [{ ingress: { routes: [], proxies: [{ path: "/api", target: "http://localhost" }] } }, "ingress.proxies"],
])("declines an ungranted network declaration before starting a launcher", async (fields, path) => {
  await expect(admitLaunchManifest({ projectDir: ".", manifestText: JSON.stringify({ version: 1, ...fields as object }) }))
    .rejects.toThrow(String(path));
});
