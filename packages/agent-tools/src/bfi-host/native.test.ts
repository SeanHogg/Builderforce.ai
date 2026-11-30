import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadNativeBfi, nativeAddonPath } from "./native.js";

/** The `bfi-node` package's own naming, as its face reports it. */
const addonFileName = (platform = "linux", arch = "x64"): string => `bfi_node.${platform}-${arch}.node`;

/** The universal install ships every platform's addon; a host must only ever resolve its own. */
describe("nativeAddonPath", () => {
  const out = path.join("/ext", "out");
  const shipped = (...names: string[]) => (file: string) => names.some((n) => file === path.join(out, n));

  it("resolves the tagged addon for this platform", () => {
    const exists = shipped("bfi_node.win32-x64.node", "bfi_node.linux-x64.node");
    expect(nativeAddonPath(out, addonFileName, { exists, platform: "win32", arch: "x64" })).toBe(path.join(out, "bfi_node.win32-x64.node"));
    expect(nativeAddonPath(out, addonFileName, { exists, platform: "linux", arch: "x64" })).toBe(path.join(out, "bfi_node.linux-x64.node"));
  });

  it("never returns another platform's addon", () => {
    const exists = shipped("bfi_node.linux-x64.node", "bfi_node.darwin-arm64.node");
    expect(nativeAddonPath(out, addonFileName, { exists, platform: "win32", arch: "x64" })).toBeUndefined();
  });

  it("never returns the untagged legacy name", () => {
    expect(nativeAddonPath(out, addonFileName, { exists: shipped("bfi_node.node"), platform: "win32", arch: "x64" })).toBeUndefined();
  });

  it("takes the first of several directories that holds this platform's addon", () => {
    const dist = path.join("/pkg", "dist", "bfi-node");
    const monorepo = path.join("/repo", "packages", "bfi-node");
    const exists = (file: string): boolean => file === path.join(monorepo, "bfi_node.linux-x64.node");
    expect(nativeAddonPath([dist, monorepo], addonFileName, { exists, platform: "linux", arch: "x64" })).toBe(path.join(monorepo, "bfi_node.linux-x64.node"));
    expect(nativeAddonPath([dist], addonFileName, { exists, platform: "linux", arch: "x64" })).toBeUndefined();
  });
});

describe("loadNativeBfi", () => {
  it("is null with no addon, and loads nothing", () => {
    const loadBfiNode = vi.fn();
    expect(loadNativeBfi({ loadBfiNode }, undefined)).toBeNull();
    expect(loadBfiNode).not.toHaveBeenCalled();
  });

  it("returns the module the face loads", () => {
    const module = { BfiEngine: class {} };
    expect(loadNativeBfi({ loadBfiNode: () => module }, "/a.node")).toBe(module);
  });

  it("regression: an addon that will not load is REPORTED and reads as no engine, never a throw", () => {
    const failure = new Error("missing libvulkan");
    const onFailure = vi.fn();
    expect(loadNativeBfi({ loadBfiNode: () => { throw failure; } }, "/a.node", onFailure)).toBeNull();
    expect(onFailure).toHaveBeenCalledWith(failure);
  });
});
