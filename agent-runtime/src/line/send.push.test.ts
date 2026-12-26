import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  pushMessage: vi.fn(),
  replyMessage: vi.fn(),
  recordChannelActivity: vi.fn(),
  logVerbose: vi.fn(),
}));

vi.mock("@line/bot-sdk", () => ({
  messagingApi: {
    MessagingApiClient: class {
      pushMessage = mocks.pushMessage;
      replyMessage = mocks.replyMessage;
    },
  },
}));
vi.mock("../config/config.js", () => ({ loadConfig: () => ({}) }));
vi.mock("./accounts.js", () => ({ resolveLineAccount: () => ({ accountId: "acct" }) }));
vi.mock("./channel-access-token.js", () => ({ resolveLineChannelAccessToken: () => "token" }));
vi.mock("../infra/channel-activity.js", () => ({
  recordChannelActivity: mocks.recordChannelActivity,
}));
vi.mock("../globals.js", () => ({ logVerbose: mocks.logVerbose }));

const {
  pushFlexMessage,
  pushImageMessage,
  pushLocationMessage,
  pushMessagesLine,
  pushTemplateMessage,
  pushTextMessageWithQuickReplies,
  replyMessageLine,
  sendMessageLine,
} = await import("./send.js");

const verbose = { verbose: true };
const template = {
  type: "template" as const,
  altText: "alt",
  template: { type: "confirm" as const, text: "ok?", actions: [] },
};
const flexContents = { type: "carousel" as const, contents: [] };
const place = { title: "T", address: "A", latitude: 1, longitude: 2 };

const pushes = [
  {
    label: "2 messages",
    type: "text",
    run: () =>
      pushMessagesLine(
        "line:user:U1",
        [
          { type: "text", text: "a" },
          { type: "text", text: "b" },
        ],
        verbose,
      ),
  },
  {
    label: "image",
    type: "image",
    run: () => pushImageMessage("line:user:U1", "https://x/i.png", undefined, verbose),
  },
  {
    label: "location",
    type: "location",
    run: () => pushLocationMessage("line:user:U1", place, verbose),
  },
  {
    label: "flex message",
    type: "flex",
    run: () => pushFlexMessage("line:user:U1", "alt", flexContents, verbose),
  },
  {
    label: "template message",
    type: "template",
    run: () => pushTemplateMessage("line:user:U1", template, verbose),
  },
  {
    label: "message with quick replies",
    type: "text",
    run: () => pushTextMessageWithQuickReplies("line:user:U1", "hi", ["Yes"], verbose),
  },
];

describe("LINE push senders", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pushMessage.mockResolvedValue({});
  });

  it.each(pushes)(
    "$label push sends, records activity and logs its own label",
    async ({ label, type, run }) => {
      await expect(run()).resolves.toEqual({ messageId: "push", chatId: "U1" });

      expect(mocks.pushMessage).toHaveBeenCalledWith({
        to: "U1",
        messages: expect.arrayContaining([expect.objectContaining({ type })]),
      });
      expect(mocks.recordChannelActivity).toHaveBeenCalledWith({
        channel: "line",
        accountId: "acct",
        direction: "outbound",
      });
      expect(mocks.logVerbose).toHaveBeenCalledWith(`line: pushed ${label} to U1`);
    },
  );

  it("regression: image, location, template and quick-reply pushes now log HTTP failures as generic and flex pushes do", async () => {
    const failure = { status: 400, statusText: "Bad Request", body: "nope" };
    mocks.pushMessage.mockRejectedValue(failure);

    const logged: string[][] = [];
    for (const { run } of pushes) {
      mocks.logVerbose.mockClear();
      await expect(run()).rejects.toBe(failure);
      logged.push(mocks.logVerbose.mock.calls.map(([message]) => String(message)));
    }

    expect(logged).toEqual([
      ["line: push message failed (400 Bad Request): nope"],
      ["line: push image failed (400 Bad Request): nope"],
      ["line: push location failed (400 Bad Request): nope"],
      ["line: push flex message failed (400 Bad Request): nope"],
      ["line: push template message failed (400 Bad Request): nope"],
      ["line: push message with quick replies failed (400 Bad Request): nope"],
    ]);
    expect(mocks.recordChannelActivity).not.toHaveBeenCalled();
  });

  it("sendMessageLine pushes media then text, with its own log and result", async () => {
    await expect(
      sendMessageLine("line:user:U1", " hi ", { verbose: true, mediaUrl: "https://x/i.png" }),
    ).resolves.toEqual({ messageId: "push", chatId: "U1" });

    expect(mocks.pushMessage.mock.calls[0]?.[0].messages).toEqual([
      expect.objectContaining({ type: "image", originalContentUrl: "https://x/i.png" }),
      { type: "text", text: "hi" },
    ]);
    expect(mocks.recordChannelActivity).toHaveBeenCalledTimes(1);
    expect(mocks.logVerbose.mock.calls).toEqual([["line: pushed message to U1"]]);
  });

  it("regression: sendMessageLine logs the HTTP error body of a failed push", async () => {
    const failure = { status: 429, body: "slow down" };
    mocks.pushMessage.mockRejectedValue(failure);

    await expect(sendMessageLine("U1", "hi")).rejects.toBe(failure);
    expect(mocks.logVerbose.mock.calls).toEqual([["line: push message failed (429): slow down"]]);
    expect(mocks.recordChannelActivity).not.toHaveBeenCalled();
  });

  it("both reply paths reply once, record once and keep their own log text", async () => {
    const messages = [{ type: "text" as const, text: "hi" }];

    await expect(
      sendMessageLine("line:user:U1", "hi", { verbose: true, replyToken: "r1" }),
    ).resolves.toEqual({ messageId: "reply", chatId: "U1" });
    await expect(replyMessageLine("r2", messages, verbose)).resolves.toBeUndefined();

    expect(mocks.replyMessage.mock.calls).toEqual([
      [{ replyToken: "r1", messages }],
      [{ replyToken: "r2", messages }],
    ]);
    expect(mocks.pushMessage).not.toHaveBeenCalled();
    expect(mocks.recordChannelActivity).toHaveBeenCalledTimes(2);
    expect(mocks.logVerbose.mock.calls).toEqual([
      ["line: replied to U1"],
      ["line: replied with 1 messages"],
    ]);
  });

  it("reports an invalid recipient before an empty message", async () => {
    await expect(sendMessageLine(" ", "")).rejects.toThrow("Recipient is required");
    await expect(sendMessageLine("U1", " ")).rejects.toThrow("Message must be non-empty");
  });

  it("truncates flex alt text to the LINE limit", async () => {
    await pushFlexMessage("U1", "x".repeat(500), flexContents);

    expect(mocks.pushMessage.mock.calls[0]?.[0].messages[0].altText).toHaveLength(400);
  });
});
