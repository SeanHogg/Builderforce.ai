import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_WORLD_LABELS } from "@builderforce/agent-world";

// `vscode.l10n.t`'s own formatting: `{name}` from a named-argument object, `{0}` from positional ones.
vi.mock("vscode", () => ({
  env: { language: "fr" },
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

import { agentsPluginConfig, agentWorldLabels } from "./agentsPluginConfig";

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

/** Every string leaf of a label tree, by its dotted key. */
function leaves(tree: object, prefix = ""): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]): Array<[string, string]> => (typeof value === "string" ? [[`${prefix}${key}`, value]] : leaves(value as object, `${prefix}${key}.`)));
}

describe("the Agent World's labels in the launcher plugin", () => {
  it("covers every label agent-world has, worded as its English defaults, placeholders intact", () => {
    const labels = new Map(leaves(agentWorldLabels()));
    for (const [key, english] of leaves(DEFAULT_WORLD_LABELS)) expect(labels.get(key), key).toBe(english);
  });

  it("regression: carries the editor's display language, which the page formats numbers, money and times in", () => {
    expect(agentsPluginConfig().locale).toBe("fr");
  });

  it.each(["", ".de", ".es", ".fr", ".zh-cn"])("is translated in bundle.l10n%s.json, with the same placeholders", (locale) => {
    const bundle = JSON.parse(readFileSync(new URL(`../../../l10n/bundle.l10n${locale}.json`, import.meta.url), "utf8")) as Record<string, string>;
    const config = agentsPluginConfig();
    const words = new Set([...leaves(config.labels).map(([, value]) => value), config.tab, config.failed, config.noModel, config.savedDuties!]);
    for (const english of words) {
      expect(bundle[english], `${locale || "en"}: ${english}`).toBeTruthy();
      expect(placeholders(bundle[english]!), english).toEqual(placeholders(english));
    }
  });
});
