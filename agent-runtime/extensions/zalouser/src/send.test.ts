import { beforeEach, describe, expect, it, vi } from "vitest";

const runZca = vi.hoisted(() => vi.fn());
vi.mock("./zca.js", () => ({ runZca }));

import { sendImageZalouser, sendLinkZalouser, sendMessageZalouser } from "./send.js";

const sentArgs = () => runZca.mock.calls[0]?.[0];

describe("zalouser send", () => {
  beforeEach(() => {
    runZca.mockReset();
    runZca.mockResolvedValue({ ok: true, stdout: "message id: m1", stderr: "" });
  });

  it("each send keeps its own zca arguments", async () => {
    await sendMessageZalouser(" t ", "hi", { profile: "p", isGroup: true });
    expect(runZca).toHaveBeenCalledWith(["msg", "send", "t", "hi", "-g"], { profile: "p" });

    runZca.mockClear();
    await sendImageZalouser(" t ", " u ", { caption: "c", isGroup: true });
    expect(sentArgs()).toEqual(["msg", "image", "t", "-u", "u", "-m", "c", "-g"]);

    runZca.mockClear();
    await sendLinkZalouser(" t ", " u ", { caption: "ignored" });
    expect(sentArgs()).toEqual(["msg", "link", "t", "u"]);
  });

  it("picks the media command from the URL and uses the text as the caption", async () => {
    for (const [mediaUrl, command] of [
      ["https://x/a.MP4", "video"],
      ["https://x/a.ogg", "voice"],
      ["https://x/a.png", "image"],
    ] as const) {
      runZca.mockClear();
      await sendMessageZalouser("t", "text", { mediaUrl, caption: "c" });
      expect(sentArgs()).toEqual(["msg", command, "t", "-u", mediaUrl, "-m", "text"]);
    }
  });

  it("reports the id, the command's error, and a thrown error", async () => {
    expect(await sendLinkZalouser("t", "u")).toEqual({ ok: true, messageId: "m1" });

    runZca.mockResolvedValueOnce({ ok: false, stdout: "", stderr: "" });
    expect(await sendLinkZalouser("t", "u")).toEqual({ ok: false, error: "Failed to send link" });

    runZca.mockResolvedValueOnce({ ok: false, stdout: "", stderr: "denied" });
    expect(await sendImageZalouser("t", "u")).toEqual({ ok: false, error: "denied" });

    runZca.mockRejectedValueOnce(new Error("boom"));
    expect(await sendMessageZalouser("t", "hi")).toEqual({ ok: false, error: "boom" });
  });

  it("sends nothing without a thread or a media URL", async () => {
    expect(await sendMessageZalouser(" ", "hi")).toEqual({
      ok: false,
      error: "No threadId provided",
    });
    expect(await sendMessageZalouser("t", "hi", { mediaUrl: " " })).toEqual({
      ok: false,
      error: "No media URL provided",
    });
    expect(runZca).not.toHaveBeenCalled();
  });
});
