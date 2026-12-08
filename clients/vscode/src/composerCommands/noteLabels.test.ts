import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { KitIssue } from "@builderforce/ide-templates/kits";

/** The message key each `t` call used, so the bundles can be checked for it. */
const keys: string[] = [];
vi.mock("vscode", () => ({ l10n: { t: (message: string) => (keys.push(message), message) } }));

import { kitIssueText } from "./noteLabels";

const conflict = { key: "agents", kept: "agents", dropped: "growth-workforce" };
/** One issue of every code: the switch is exhaustive, so a new code fails to compile here until it is worded. */
const ISSUES: { [C in KitIssue["code"]]: Extract<KitIssue, { code: C }>["params"] } = {
  "unknown-kit": { kit: "x", namedKits: ["a"], frontends: ["react"], backends: ["node"], agentKits: ["agents"] },
  "unknown-extra": { extra: "x", extras: ["agents"] },
  "missing-requirement": { part: "postgres", kind: "backend" },
  "path-conflict": conflict,
  "service-conflict": conflict,
  "resource-conflict": conflict,
  "capability-conflict": conflict,
  "unknown-service": { part: "postgres", service: "api" },
  "agent-conflict": conflict,
};

describe("kit issue wording", () => {
  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("words every issue code from bundle.l10n%s.json", (locale) => {
    const bundle = JSON.parse(readFileSync(new URL(`../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    for (const [code, params] of Object.entries(ISSUES)) {
      keys.length = 0;
      kitIssueText({ code, params, message: "" } as KitIssue);
      expect(keys.length, code).toBeGreaterThan(0);
      for (const key of keys) expect(bundle[key], `${locale || "en"}: ${code}: ${key}`).toBeTruthy();
    }
  });
});
