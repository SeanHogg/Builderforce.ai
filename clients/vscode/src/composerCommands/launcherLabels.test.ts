import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LAUNCHER_LABELS } from "@seanhogg/builderforce-webcontainers/launcher/server";

// `vscode.l10n.t`'s own formatting: `{name}` from a named-argument object, `{0}` from positional ones.
vi.mock("vscode", () => ({
  l10n: {
    t: (message: string, ...args: unknown[]) => {
      const named = args.length === 1 && typeof args[0] === "object" && args[0] !== null ? (args[0] as Record<string, unknown>) : undefined;
      return message.replace(/\{(\w+)\}/g, (match, key: string) => {
        const value = named ? named[key] : args[Number(key)];
        return value === undefined ? match : String(value);
      });
    },
  },
}));

import { launcherPageLabels } from "./launcherLabels";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe("the launcher page's labels", () => {
  it("covers every label the installed runtime has, worded as its English defaults, placeholders intact", () => {
    const labels = launcherPageLabels() as unknown as Record<string, string>;
    // The published runtime still calls itself "WebContainers"; the editor shows its current name.
    for (const [key, english] of Object.entries(DEFAULT_LAUNCHER_LABELS)) expect(labels[key], key).toBe(english.replace("WebContainers", "BuilderForce Runtime"));
  });

  it("includes the newer runtime's copy-diagnostics labels", () => {
    expect(launcherPageLabels()).toMatchObject({ copyDiagnostics: "Copy diagnostics", copyDiagnosticsDone: "Copied", copyDiagnosticsFailed: "Copy failed" });
  });

  it("regression: 2026.11.71 size labels take a formatted size with its unit, never a bare MB number", () => {
    const labels = launcherPageLabels() as unknown as Record<string, string>;
    expect(labels).not.toHaveProperty("factMegabytes");
    expect(labels).toMatchObject({
      factSize: "{done} of {total}",
      filesReadSummary: "{files} files · {size} read",
      launchLogPlan: "plan: {files} files, {size} in {folders} folders",
      launchLogRead: "read {pct}% · {done} / {total} files · {size} · now {folder}",
    });
    expect(labels.projectCapped).toContain("{maxFiles} files or {maxSize}.");
    for (const text of Object.values(labels)) expect(text, text).not.toMatch(/\{mb\}|\{maxMegabytes\}/);
  });

  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("regression: bundle.l10n%s.json drops the old MB-number launcher keys", (locale) => {
    const bundle = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    for (const [key, value] of Object.entries(bundle)) {
      expect(key, key).not.toMatch(/\{mb\}|\{maxMegabytes\}/);
      expect(value, key).not.toMatch(/\{mb\}|\{maxMegabytes\}/);
    }
    expect(bundle).not.toHaveProperty(["{done} of {total} MB"]);
  });

  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("is translated in bundle.l10n%s.json, with the same placeholders", (locale) => {
    const bundle = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    // An estimated CPU reading must stay distinguishable from a measured one in every locale.
    const labels = launcherPageLabels();
    expect(bundle[labels.cpuEstimated]).not.toBe(bundle[labels.cpu]);
    for (const english of new Set(Object.values(labels))) {
      expect(bundle[english], `${locale || "en"}: ${english}`).toBeTruthy();
      expect(placeholders(bundle[english]!), english).toEqual(placeholders(english));
    }
  });
});
