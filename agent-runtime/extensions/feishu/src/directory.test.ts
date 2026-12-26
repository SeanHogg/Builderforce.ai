import type { BuilderForceAgentsConfig } from "@seanhogg/builderforce-agents/plugin-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

const userListMock = vi.hoisted(() => vi.fn());
const chatListMock = vi.hoisted(() => vi.fn());
const resolveFeishuAccountMock = vi.hoisted(() => vi.fn());

vi.mock("./client.js", () => ({
  createFeishuClient: () => ({
    contact: { user: { list: userListMock } },
    im: { chat: { list: chatListMock } },
  }),
}));
vi.mock("./accounts.js", () => ({ resolveFeishuAccount: resolveFeishuAccountMock }));

import {
  listFeishuDirectoryGroups,
  listFeishuDirectoryPeers,
  listFeishuDirectoryLive,
} from "./directory.js";

const cfg = {} as BuilderForceAgentsConfig;
const config = {
  allowFrom: ["*", " user:ou_1 ", 42, "ou_2"],
  dms: { ou_2: {}, ou_3: {} },
  groups: { "*": {}, oc_1: {} },
  groupAllowFrom: ["oc_1", "OC_2", "*"],
};

const ids = (entries: Array<{ id: string }>) => entries.map((entry) => entry.id);

describe("feishu directory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveFeishuAccountMock.mockReturnValue({ configured: true, accountId: "main", config });
  });

  it("regression: lists configured peers normalized, unique and without the wildcard", async () => {
    const peers = await listFeishuDirectoryPeers({ cfg });
    expect(ids(peers)).toEqual(["ou_1", "42", "ou_2", "ou_3"]);
    expect(peers[0]).toEqual({ kind: "user", id: "ou_1" });
  });

  it("regression: a wildcard DM entry is not listed as a peer", async () => {
    resolveFeishuAccountMock.mockReturnValue({
      configured: true,
      accountId: "main",
      config: { allowFrom: ["*"], dms: { "*": {}, " * ": {}, ou_3: {} } },
    });
    expect(ids(await listFeishuDirectoryPeers({ cfg }))).toEqual(["ou_3"]);
  });

  it("regression: lists configured groups, filtered and limited", async () => {
    expect(await listFeishuDirectoryGroups({ cfg })).toEqual([
      { kind: "group", id: "oc_1" },
      { kind: "group", id: "OC_2" },
    ]);
    expect(ids(await listFeishuDirectoryGroups({ cfg, query: " oc_2 " }))).toEqual(["OC_2"]);
    expect(ids(await listFeishuDirectoryGroups({ cfg, limit: 1 }))).toEqual(["oc_1"]);
  });

  it("regression: each live list reads its own endpoint and page cap", async () => {
    userListMock.mockResolvedValue({
      code: 0,
      data: { items: [{ open_id: "ou_9", name: "Ann" }, { name: "no id" }, { open_id: "ou_8" }] },
    });
    chatListMock.mockResolvedValue({ code: 0, data: { items: [{ chat_id: "oc_9", name: "" }] } });

    expect(await listFeishuDirectoryLive("user", { cfg, limit: 500 })).toEqual([
      { kind: "user", id: "ou_9", name: "Ann" },
      { kind: "user", id: "ou_8", name: undefined },
    ]);
    expect(userListMock).toHaveBeenCalledWith({ params: { page_size: 50 } });
    expect(ids(await listFeishuDirectoryLive("user", { cfg, query: "ann" }))).toEqual(["ou_9"]);
    expect(ids(await listFeishuDirectoryLive("user", { cfg, limit: 1 }))).toEqual(["ou_9"]);

    expect(ids(await listFeishuDirectoryLive("group", { cfg, limit: 500 }))).toEqual(["oc_9"]);
    expect(chatListMock).toHaveBeenCalledWith({ params: { page_size: 100 } });
  });

  it("returns nothing for an API error code and the configured list when the call throws", async () => {
    chatListMock.mockResolvedValueOnce({ code: 99 });
    expect(await listFeishuDirectoryLive("group", { cfg })).toEqual([]);
    chatListMock.mockRejectedValueOnce(new Error("down"));
    expect(ids(await listFeishuDirectoryLive("group", { cfg }))).toEqual(["oc_1", "OC_2"]);
  });

  it("uses the configured list for an unconfigured account", async () => {
    resolveFeishuAccountMock.mockReturnValue({ configured: false, accountId: "main", config });
    expect(ids(await listFeishuDirectoryLive("user", { cfg, limit: 1 }))).toEqual(["ou_1"]);
    expect(userListMock).not.toHaveBeenCalled();
  });
});
