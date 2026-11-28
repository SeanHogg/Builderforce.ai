import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { BuilderForceAgentsConfig, PluginRuntime } from "@seanhogg/builderforce-agents/plugin-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendBlueBubblesMedia } from "./media-send.js";
import { setBlueBubblesRuntime } from "./runtime.js";

const sendBlueBubblesAttachmentMock = vi.hoisted(() => vi.fn());

vi.mock("./attachments.js", () => ({ sendBlueBubblesAttachment: sendBlueBubblesAttachmentMock }));
vi.mock("./send.js", () => ({ sendMessageBlueBubbles: vi.fn() }));
vi.mock("./monitor.js", () => ({ resolveBlueBubblesMessageId: vi.fn((id: string) => id) }));

const tempDirs: string[] = [];
const makeTempDir = async (): Promise<string> => {
  const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-bb-contain-")));
  tempDirs.push(dir);
  return dir;
};
const cfgWithRoots = (roots: string[]): BuilderForceAgentsConfig =>
  ({ channels: { bluebubbles: { mediaLocalRoots: roots } } }) as unknown as BuilderForceAgentsConfig;

beforeEach(() => {
  setBlueBubblesRuntime({
    version: "1.0.0",
    media: { detectMime: vi.fn().mockResolvedValue("text/plain") },
    channel: { media: { fetchRemoteMedia: vi.fn() } },
  } as unknown as PluginRuntime);
  sendBlueBubblesAttachmentMock.mockReset();
  sendBlueBubblesAttachmentMock.mockResolvedValue({ messageId: "msg-1" });
});

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe("bluebubbles media-send containment", () => {
  it("regression: a file inside a configured root is sent", async () => {
    const root = await makeTempDir();
    const file = path.join(root, "sub", "a.txt");
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, "ok", "utf8");
    await expect(sendBlueBubblesMedia({ cfg: cfgWithRoots([root]), to: "chat:1", mediaPath: file })).resolves.toEqual({ messageId: "msg-1" });
  });

  it("regression: a ../ escape out of the root is refused", async () => {
    const parent = await makeTempDir();
    const root = path.join(parent, "b");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(parent, "outside.txt"), "no", "utf8");
    await expect(
      sendBlueBubblesMedia({ cfg: cfgWithRoots([root]), to: "chat:1", mediaPath: path.join(root, "..", "outside.txt") }),
    ).rejects.toThrow(/not under any configured mediaLocalRoots/i);
    expect(sendBlueBubblesAttachmentMock).not.toHaveBeenCalled();
  });

  it("regression: a prefix-sibling (b vs bc) is refused", async () => {
    const parent = await makeTempDir();
    const root = path.join(parent, "b");
    const sibling = path.join(parent, "bc");
    await fs.mkdir(root, { recursive: true });
    await fs.mkdir(sibling, { recursive: true });
    await fs.writeFile(path.join(sibling, "f.txt"), "no", "utf8");
    await expect(
      sendBlueBubblesMedia({ cfg: cfgWithRoots([root]), to: "chat:1", mediaPath: path.join(sibling, "f.txt") }),
    ).rejects.toThrow(/not under any configured mediaLocalRoots/i);
    expect(sendBlueBubblesAttachmentMock).not.toHaveBeenCalled();
  });

  it("regression: a directory link inside the root that points outside it is refused", async () => {
    const root = await makeTempDir();
    const outside = await makeTempDir();
    await fs.writeFile(path.join(outside, "secret.txt"), "no", "utf8");
    // A junction on Windows (no symlink privilege needed); a plain directory symlink elsewhere.
    await fs.symlink(outside, path.join(root, "link"), "junction");
    await expect(
      sendBlueBubblesMedia({ cfg: cfgWithRoots([root]), to: "chat:1", mediaPath: path.join(root, "link", "secret.txt") }),
    ).rejects.toThrow();
    expect(sendBlueBubblesAttachmentMock).not.toHaveBeenCalled();
  });
});
