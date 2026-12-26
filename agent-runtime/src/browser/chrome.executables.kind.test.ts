import { describe, expect, it } from "vitest";
import { inferBrowserKind } from "./chrome.executables.js";

describe("inferBrowserKind", () => {
  it.each([
    ["com.google.Chrome", "chrome"],
    ["com.google.Chrome.canary", "canary"],
    ["com.brave.Browser", "brave"],
    ["com.microsoft.EdgeCanary", "edge"],
    ["org.chromium.Chromium", "chromium"],
    ["com.vivaldi.Vivaldi", "chromium"],
    ["company.thebrowser.Browser", "chromium"],
  ])("regression: bundle id %s is %s", (bundleId, kind) => {
    expect(inferBrowserKind(bundleId)).toBe(kind);
  });

  it.each([
    ["chrome.exe", "chrome"],
    ["google-chrome-stable", "chrome"],
    ["msedge.exe", "edge"],
    ["brave-browser", "brave"],
    ["chromium-browser", "chromium"],
    ["google chrome canary", "canary"],
    ["opera-gx", "chromium"],
    ["launcher.exe", "chrome"],
  ])("regression: executable %s is %s", (name, kind) => {
    expect(inferBrowserKind(name)).toBe(kind);
  });
});
