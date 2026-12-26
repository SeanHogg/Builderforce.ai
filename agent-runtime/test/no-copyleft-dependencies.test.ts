import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { copyleftProblems, installedLicences } from "../../scripts/lib/copyleftDependencies.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("the published runtime's production dependencies", () => {
  it("regression: none is GPL, AGPL or LGPL, as libsignal 6 and whatsapp-rust-bridge were", () => {
    const licences = installedLicences(repoRoot);
    const { checked, problems } = copyleftProblems({
      lockText: readFileSync(path.join(repoRoot, "pnpm-lock.yaml"), "utf8"),
      importer: "agent-runtime",
      licences,
    });
    // This job's install leaves brain-embedded's dependencies out; the licences job of agent-release.yml installs and reads them.
    expect(problems.filter((problem: string) => !problem.includes(": not installed"))).toEqual([]);
    // The tree was really read: the WhatsApp library that used to bring them in, and its signal library, are installed.
    for (const name of ["@whiskeysockets/baileys@", "libsignal@"]) {
      const id = checked.find((entry: string) => entry.startsWith(name));
      expect(licences.get(id)).toBe("(MIT)");
    }
  });
});
