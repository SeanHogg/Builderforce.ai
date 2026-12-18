import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SkillInstallSpec } from "./skills.js";

const runCommandWithTimeoutMock = vi.fn();
const hasBinaryMock = vi.fn();

vi.mock("../process/exec.js", () => ({
  runCommandWithTimeout: (...args: unknown[]) => runCommandWithTimeoutMock(...args),
}));

vi.mock("../shared/config-eval.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/config-eval.js")>();
  return {
    ...actual,
    hasBinary: (...args: unknown[]) => hasBinaryMock(...args),
  };
});

vi.mock("../infra/brew.js", () => ({
  resolveBrewExecutable: () => undefined,
}));

import { ensureToolchainInstalled } from "./skills-install.js";

const spec = (kind: SkillInstallSpec["kind"]) => ({ kind }) as SkillInstallSpec;
const present = (...bins: string[]) =>
  hasBinaryMock.mockImplementation((bin: string) => bins.includes(bin));
const calledArgv = () => runCommandWithTimeoutMock.mock.calls.map((call) => call[0] as string[]);

describe("ensureToolchainInstalled", () => {
  beforeEach(() => {
    runCommandWithTimeoutMock.mockReset();
    hasBinaryMock.mockReset();
    runCommandWithTimeoutMock.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
  });

  it("regression: a spec that needs no toolchain returns undefined", async () => {
    present();
    expect(await ensureToolchainInstalled({ spec: spec("node"), timeoutMs: 1000 })).toBeUndefined();
    expect(runCommandWithTimeoutMock).not.toHaveBeenCalled();
  });

  it.each(["uv", "go"] as const)(
    "regression: %s already present returns undefined without installing",
    async (kind) => {
      present(kind);
      expect(
        await ensureToolchainInstalled({ spec: spec(kind), brewExe: "brew", timeoutMs: 1000 }),
      ).toBeUndefined();
      expect(runCommandWithTimeoutMock).not.toHaveBeenCalled();
    },
  );

  it("regression: uv without brew returns the manual-install message", async () => {
    present();
    const result = await ensureToolchainInstalled({ spec: spec("uv"), timeoutMs: 1000 });
    expect(result?.ok).toBe(false);
    expect(result?.message).toBe(
      "uv not installed — install manually: https://docs.astral.sh/uv/getting-started/installation/",
    );
    expect(runCommandWithTimeoutMock).not.toHaveBeenCalled();
  });

  it("regression: go without brew but with apt-get installs through apt", async () => {
    present("apt-get", "sudo");
    const result = await ensureToolchainInstalled({ spec: spec("go"), timeoutMs: 1000 });
    expect(result).toBeUndefined();
    expect(calledArgv().some((argv) => argv.includes("golang-go"))).toBe(true);
  });

  it("regression: go without brew or apt-get returns the manual-install message", async () => {
    present();
    const result = await ensureToolchainInstalled({ spec: spec("go"), timeoutMs: 1000 });
    expect(result?.ok).toBe(false);
    expect(result?.message).toBe("go not installed — install manually: https://go.dev/doc/install");
    expect(runCommandWithTimeoutMock).not.toHaveBeenCalled();
  });

  it.each(["uv", "go"] as const)(
    "regression: a failed brew install of %s names the toolchain and carries the output",
    async (kind) => {
      present();
      runCommandWithTimeoutMock.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });
      const result = await ensureToolchainInstalled({
        spec: spec(kind),
        brewExe: "/opt/homebrew/bin/brew",
        timeoutMs: 1000,
      });
      expect(calledArgv()).toEqual([["/opt/homebrew/bin/brew", "install", kind]]);
      expect(result).toEqual({
        ok: false,
        message: `Failed to install ${kind} (brew)`,
        stdout: "",
        stderr: "boom",
        code: 1,
      });
    },
  );

  it.each(["uv", "go"] as const)(
    "regression: a successful brew install of %s returns undefined",
    async (kind) => {
      present();
      expect(
        await ensureToolchainInstalled({ spec: spec(kind), brewExe: "brew", timeoutMs: 1000 }),
      ).toBeUndefined();
    },
  );
});
