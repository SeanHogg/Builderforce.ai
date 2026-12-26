import { describe, expect, it } from "vitest";
import type { ToolDisplaySpec } from "./tool-display-common.js";
import {
  formatToolDetailText,
  resolveToolDisplayText,
  type ToolDisplayConfig,
} from "./tool-display-resolve.js";

const config: ToolDisplayConfig<ToolDisplaySpec & { emoji?: string }> = {
  fallback: { detailKeys: ["target"] },
  tools: {
    known: {
      label: "Known tool",
      emoji: "🔧",
      detailKeys: ["id"],
      actions: { send: { label: "send_now", detailKeys: ["to"] } },
    },
  },
};

const surface = {
  config,
  detailOptions: { mode: "first" as const, coerce: { includeZero: true } },
  shortenHome: (text: string) => text.replace("/home/me", "~"),
};

describe("resolveToolDisplayText", () => {
  it("reads the tool's config and its action's own label and keys", () => {
    const { spec, text } = resolveToolDisplayText(
      { name: "Known", args: { action: " send ", to: "bob", id: "1" } },
      surface,
    );
    expect(spec?.emoji).toBe("🔧");
    expect(text).toEqual({
      name: "Known",
      title: "Known",
      label: "Known tool",
      verb: "send now",
      detail: "bob",
    });
  });

  it("applies the surface's detail options", () => {
    const params = { name: "known", args: { id: 0 } };
    expect(resolveToolDisplayText(params, surface).text.detail).toBe("0");
    const strict = { ...surface, detailOptions: { mode: "first" as const } };
    expect(resolveToolDisplayText(params, strict).text.detail).toBeUndefined();
  });

  it("falls back for an unknown tool, then to meta, and shortens the home path", () => {
    const { spec, text } = resolveToolDisplayText(
      { name: "my_tool", meta: "/home/me/x" },
      surface,
    );
    expect(spec).toBeUndefined();
    expect(text).toEqual({
      name: "my_tool",
      title: "My Tool",
      label: "My Tool",
      verb: "my tool",
      detail: "~/x",
    });
    expect(resolveToolDisplayText({ name: "x_y", args: { target: "t" } }, surface).text.detail).toBe("t");
  });

  it("uses the built-in detail and verb of known tools", () => {
    const read = resolveToolDisplayText({ name: "read", args: { path: "/home/me/a" } }, surface);
    expect(read.text.detail).toBe("from ~/a");
    const search = resolveToolDisplayText({ name: "web_search", args: { query: "q" } }, surface);
    expect(search.text).toMatchObject({ verb: "search", detail: 'for "q"' });
    expect(resolveToolDisplayText({ name: "web_fetch" }, surface).text.verb).toBe("fetch");
  });
});

describe("formatToolDetailText", () => {
  it("compacts a joined detail and leaves any other alone", () => {
    expect(formatToolDetailText("a 1 · b 2")).toBe("with a 1, b 2");
    expect(formatToolDetailText("plain")).toBe("plain");
    expect(formatToolDetailText(" · ")).toBeUndefined();
    expect(formatToolDetailText(undefined)).toBeUndefined();
  });
});
