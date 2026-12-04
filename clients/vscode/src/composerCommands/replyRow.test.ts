import { describe, expect, it } from "vitest";
import { parseComposerCommandRow } from "@seanhogg/builderforce-brain-embedded";
import type { ComposerReply } from "./reply";
import { persistableReply, replyRowOf, replyText } from "./replyRow";

const live: ComposerReply = {
  kind: "text",
  tone: "info",
  lines: ["Started app"],
  link: "https://127.0.0.1:4000/#token=s3cret&x=1",
  actions: [{ label: "Open", command: "/launch external" }],
};

describe("persistableReply", () => {
  it("strips the fragment from a link and leaves everything else", () => {
    expect(persistableReply(live)).toEqual({ ...live, link: "https://127.0.0.1:4000/" });
  });

  it("returns a reply with no link, or a link with no fragment, as it is", () => {
    const plain: ComposerReply = { kind: "text", tone: "info", lines: ["ok"] };
    expect(persistableReply(plain)).toBe(plain);
    const noFragment: ComposerReply = { ...plain, link: "https://x/y" };
    expect(persistableReply(noFragment)).toBe(noFragment);
  });
});

describe("replyRowOf", () => {
  it("regression: the persisted row (content AND metadata) never contains the launcher token", () => {
    const row = replyRowOf("job-1", live);
    expect(row.content).not.toContain("#token");
    expect(row.content).not.toContain("s3cret");
    expect(row.metadata).not.toContain("#token");
    expect(row.metadata).not.toContain("s3cret");
    expect(row.content).toBe("Started app\nhttps://127.0.0.1:4000/");
    // The live reply is untouched: the person can still click the full link this session.
    expect(live.link).toBe("https://127.0.0.1:4000/#token=s3cret&x=1");
  });

  it("is a reply row linked to its job, idempotent under its event key", () => {
    const row = replyRowOf("job-1", live);
    expect(row).toMatchObject({ role: "assistant", eventKey: "composer:job-1:reply" });
    expect(parseComposerCommandRow(row)).toMatchObject({ kind: "reply", jobId: "job-1", reply: { link: "https://127.0.0.1:4000/" } });
  });
});

describe("replyText", () => {
  it("reads a text reply as its lines then its link, and a help reply as its lines then each command", () => {
    expect(replyText({ kind: "text", tone: "info", lines: ["a"], link: "https://x/" })).toBe("a\nhttps://x/");
    expect(replyText({
      kind: "help",
      lines: ["Invalid."],
      help: { entries: [{ id: "launch", syntax: "/launch [env]", description: "Run the app" }] } as never,
    })).toBe("Invalid.\n/launch [env] — Run the app");
  });
});
