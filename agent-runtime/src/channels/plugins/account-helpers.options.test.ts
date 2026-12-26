import { describe, expect, it } from "vitest";
import {
  createAccountConfigHelpers,
  createAccountListHelpers,
  pickDefaultAccountId,
  sortAccountIdsOrDefault,
} from "./account-helpers.js";

type TestAccount = { name?: string; mode?: string; accounts?: unknown; defaultAccount?: string };

const cfg = (section: Record<string, unknown>) => ({ channels: { testchannel: section } });

describe("sortAccountIdsOrDefault / pickDefaultAccountId", () => {
  it("falls back to the default account and sorts without mutating", () => {
    const ids = ["b", "a"];
    expect(sortAccountIdsOrDefault([])).toEqual(["default"]);
    expect(sortAccountIdsOrDefault(ids)).toEqual(["a", "b"]);
    expect(ids).toEqual(["b", "a"]);
  });

  it("prefers the default account, then the first id", () => {
    expect(pickDefaultAccountId(["a", "default"])).toBe("default");
    expect(pickDefaultAccountId(["b", "a"])).toBe("b");
    expect(pickDefaultAccountId([])).toBe("default");
  });
});

describe("createAccountListHelpers options", () => {
  it("normalizes and de-duplicates ids only when asked", () => {
    const config = cfg({ accounts: { Work: {}, work: {}, "": {} } });
    expect(createAccountListHelpers("testchannel").listConfiguredAccountIds(config)).toEqual([
      "Work",
      "work",
    ]);
    expect(
      createAccountListHelpers("testchannel", { normalizeIds: true }).listConfiguredAccountIds(
        config,
      ),
    ).toEqual(["work"]);
  });

  it("regression: a blank key counts as the default account unless skipBlankKeys is set", () => {
    const config = cfg({ accounts: { "  ": {}, work: {} } });
    expect(
      createAccountListHelpers("testchannel", { normalizeIds: true }).listAccountIds(config),
    ).toEqual(["default", "work"]);
    expect(
      createAccountListHelpers("testchannel", {
        normalizeIds: true,
        skipBlankKeys: true,
      }).listAccountIds(config),
    ).toEqual(["work"]);
  });

  it("regression: only channels that opt in read the defaultAccount setting", () => {
    const config = cfg({ defaultAccount: " work ", accounts: { default: {}, work: {} } });
    const optedIn = createAccountListHelpers("testchannel", { useDefaultAccountSetting: true });
    expect(optedIn.resolveDefaultAccountId(config)).toBe("work");
    expect(optedIn.resolveDefaultAccountId(cfg({ defaultAccount: "  " }))).toBe("default");
    expect(createAccountListHelpers("testchannel").resolveDefaultAccountId(config)).toBe("default");
  });
});

describe("createAccountConfigHelpers", () => {
  it("returns undefined without accounts and merges only the channel settings", () => {
    const { resolveAccountConfig, mergeAccountConfig } =
      createAccountConfigHelpers<TestAccount>("testchannel");
    expect(resolveAccountConfig({}, "work")).toBeUndefined();
    expect(mergeAccountConfig({}, "work")).toEqual({});
    expect(mergeAccountConfig(cfg({ mode: "base" }), "work")).toEqual({ mode: "base" });
  });

  it("regression: an array is not an accounts map, so its indexes are not account ids", () => {
    const config = cfg({ mode: "base", accounts: [{ name: "First" }] });
    expect(createAccountListHelpers("testchannel").listAccountIds(config)).toEqual(["default"]);
    const { resolveAccountConfig, mergeAccountConfig } = createAccountConfigHelpers<TestAccount>(
      "testchannel",
      { matchNormalizedKeys: true },
    );
    expect(resolveAccountConfig(config, "0")).toBeUndefined();
    expect(mergeAccountConfig(config, "0")).toEqual({ mode: "base" });
  });

  it("overrides channel settings with account settings and drops accounts", () => {
    const { mergeAccountConfig } = createAccountConfigHelpers<TestAccount>("testchannel");
    const config = cfg({ mode: "base", name: "Base", accounts: { work: { name: "Work" } } });
    expect(mergeAccountConfig(config, "work")).toEqual({ mode: "base", name: "Work" });
    expect(config.channels.testchannel.accounts).toBeDefined();
  });

  it("omits extra base keys only when configured", () => {
    const config = cfg({ mode: "base", defaultAccount: "work" });
    expect(
      createAccountConfigHelpers<TestAccount>("testchannel").mergeAccountConfig(config, "work"),
    ).toEqual({ mode: "base", defaultAccount: "work" });
    expect(
      createAccountConfigHelpers<TestAccount>("testchannel", {
        omitBaseKeys: ["defaultAccount"],
      }).mergeAccountConfig(config, "work"),
    ).toEqual({ mode: "base" });
  });

  it("regression: matches mixed-case keys only when matchNormalizedKeys is set", () => {
    const config = cfg({ accounts: { "My Work": { name: "Work" } } });
    expect(
      createAccountConfigHelpers<TestAccount>("testchannel").resolveAccountConfig(
        config,
        "my-work",
      ),
    ).toBeUndefined();
    expect(
      createAccountConfigHelpers<TestAccount>("testchannel", {
        matchNormalizedKeys: true,
      }).resolveAccountConfig(config, "my-work"),
    ).toEqual({ name: "Work" });
  });
});
