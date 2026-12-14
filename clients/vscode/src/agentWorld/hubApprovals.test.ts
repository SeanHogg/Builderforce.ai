import { expect, it, vi } from "vitest";
import { createAgentWorldHub } from "./agentWorldHub";
import { bindHubApprovals } from "./askPort";
import { awaitPrompt } from "../chat/toolCallPromptEvents";

it("answers one live prompt even when two cards submit and a chat answers after the World", async () => {
  const hub = createAgentWorldHub({ log: vi.fn(), now: () => 42 });
  const release = vi.fn(async () => {});
  const bound = bindHubApprovals(hub, { release });
  const id = "confirm:101";
  const asked = { type: "agent.waiting", askId: id, agentId: "chat:1", question: "publish?", kind: "approval", options: [] } as const;
  const raise = () => hub.emit([{ ...asked, options: [] }]);
  try {
    let chat!: (decision: "apply" | "skip") => void;
    const parked = awaitPrompt(id, () => {
      raise();
      return new Promise(resolve => { chat = resolve; });
    });
    const first = hub.history().at(-1)!.seq;
    await Promise.all([bound.answer({ askId: id, approved: false }, first), bound.answer({ askId: id, approved: true }, first)]);
    await expect(parked).resolves.toBe("skip");
    chat("apply");
    expect(release).not.toHaveBeenCalled();
    hub.emit([{ type: "agent.answered", askId: id }]);
    raise();
    const second = hub.history().at(-1)!.seq;
    await bound.answer({ askId: id, approved: true }, first);
    expect(release).not.toHaveBeenCalled();
    await Promise.all([bound.answer({ askId: id, approved: true }, second), bound.answer({ askId: id, approved: false }, second)]);
    expect(release).toHaveBeenCalledExactlyOnceWith({ askId: id, approved: true });
    hub.emit([{ type: "agent.answered", askId: id }]);
    await bound.answer({ askId: id, approved: false }, second);
    expect(release).toHaveBeenCalledTimes(1);
  } finally { bound.dispose(); hub.dispose(); }
});
