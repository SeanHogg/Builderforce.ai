import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { admitLaunchManifest, type AdmitLaunchText } from "./admitLaunchManifest";

// Worded as `labels.ts` words them; the paths stay so each refusal is checkable.
const text: AdmitLaunchText = {
  launchCannotScheduleJob: (job) => `This launcher cannot schedule manifest jobs (jobs.${job}).`,
  launchCannotIsolateChildren: "This launcher cannot isolate manifest children.",
  launchCannotReserveBudget: "This launcher cannot reserve the declared resourceBudget.",
};

it("pins the admitted canonical manifest even when a different legacy file exists", async () => {
  const projectDir = await mkdtemp(join(tmpdir(), "launch-manifest-"));
  try {
    const canonical = JSON.stringify({ version: 1, egress: ["https://esm.sh"] });
    await mkdir(join(projectDir, ".builderforce"));
    await writeFile(join(projectDir, ".builderforce/builderforce.json"), canonical);
    await writeFile(join(projectDir, "builderforce.json"), JSON.stringify({ version: 1, egress: ["*"] }));
    expect((await admitLaunchManifest({ projectDir }, text)).manifestText).toBe(canonical);
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
});

it.each([
  [{ egress: ["https://ungranted.example"] }, "egress.0"],
  [{ egress: "*" }, "egress"],
  [{ services: { api: { runtime: "node", command: "node api.js" } },
     jobs: { tick: { schedule: "* * * * *", run: { service: "api", command: "node tick.js" } } } }, "jobs.tick"],
  [{ children: { worker: "worker" } }, "children"],
  [{ resourceBudget: { cpuMillis: 100, memoryMiB: 64, wallSeconds: 60, storageMiB: 1 } }, "resourceBudget"],
  [{ ingress: { routes: [], proxies: [{ path: "/api", target: "http://localhost" }] } }, "ingress.proxies"],
])("declines an unsupported declaration before starting a launcher", async (fields, path) => {
  await expect(admitLaunchManifest({ projectDir: ".", manifestText: JSON.stringify({ version: 1, ...fields as object }) }, text))
    .rejects.toThrow(String(path));
});

it("words the launcher's refusals through the editor's labels, not inline English", async () => {
  const worded: AdmitLaunchText = { launchCannotScheduleJob: (job) => `JOB:${job}`, launchCannotIsolateChildren: "CHILDREN", launchCannotReserveBudget: "BUDGET" };
  const admit = (fields: object) => admitLaunchManifest({ projectDir: ".", manifestText: JSON.stringify({ version: 1, ...fields }) }, worded);
  await expect(admit({ services: { api: { runtime: "node", command: "node api.js" } },
    jobs: { tick: { schedule: "* * * * *", run: { service: "api", command: "node tick.js" } } } })).rejects.toThrow(/^JOB:tick$/);
  await expect(admit({ resourceBudget: { cpuMillis: 100, memoryMiB: 64, wallSeconds: 60, storageMiB: 1 } })).rejects.toThrow(/^BUDGET$/);
});
