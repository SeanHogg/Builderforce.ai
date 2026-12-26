import type { PluginRuntime } from "@seanhogg/builderforce-agents/plugin-sdk";
import { describe, expect, it } from "vitest";
import { setMatrixRuntime } from "../runtime.js";
import type { CoreConfig } from "../types.js";
import { resolveMatrixAccountEntry } from "./account-config.js";
import { resolveMatrixConfigForAccount } from "./client.js";
import { resolveMediaMaxBytes } from "./send/client.js";

const MB = 1024 * 1024;

const cfg = {
  channels: {
    matrix: {
      homeserver: "https://base.example.org",
      userId: "@base:example.org",
      mediaMaxMb: 1,
      accounts: {
        Work: { userId: "@work:example.org", mediaMaxMb: 5 },
        home: { userId: "@home:example.org" },
      },
    },
  },
} as CoreConfig;

describe("matrix account entry lookup", () => {
  it("finds exact and mixed-case keys, and nothing for an unknown account", () => {
    expect(resolveMatrixAccountEntry(cfg, "home")?.userId).toBe("@home:example.org");
    expect(resolveMatrixAccountEntry(cfg, "work")?.userId).toBe("@work:example.org");
    expect(resolveMatrixAccountEntry(cfg, "other")).toBeUndefined();
    expect(resolveMatrixAccountEntry({}, "home")).toBeUndefined();
  });

  it("regression: client config merges a mixed-case account over the top-level settings", () => {
    expect(resolveMatrixConfigForAccount(cfg, " WORK ", {})).toMatchObject({
      homeserver: "https://base.example.org",
      userId: "@work:example.org",
    });
    expect(resolveMatrixConfigForAccount(cfg, "other", {}).userId).toBe("@base:example.org");
  });

  it("regression: the media limit uses the account's own value, then the top-level one", () => {
    setMatrixRuntime({ config: { loadConfig: () => cfg } } as unknown as PluginRuntime);
    expect(resolveMediaMaxBytes(" WORK ")).toBe(5 * MB);
    expect(resolveMediaMaxBytes("home")).toBe(1 * MB);
    expect(resolveMediaMaxBytes()).toBe(1 * MB);
  });
});
