import { describe, expect, it, vi } from "vitest";
import "./test-mocks.js";
import {
  addBlueBubblesParticipant,
  editBlueBubblesMessage,
  leaveBlueBubblesChat,
  markBlueBubblesChatRead,
  removeBlueBubblesParticipant,
  renameBlueBubblesChat,
  unsendBlueBubblesMessage,
} from "./chat.js";
import { getCachedBlueBubblesPrivateApiStatus } from "./probe.js";
import { sendBlueBubblesReaction } from "./reactions.js";
import { installBlueBubblesFetchTestHooks } from "./test-harness.js";

const mockFetch = vi.fn();
const privateApiStatus = vi.mocked(getCachedBlueBubblesPrivateApiStatus);

installBlueBubblesFetchTestHooks({ mockFetch, privateApiStatusMock: privateApiStatus });

const opts = { serverUrl: "http://localhost:1234", password: "test" };

const calls: Array<{
  name: string;
  run: () => Promise<void>;
  method: string;
  path: string;
  body?: unknown;
  action: string;
  feature: string;
}> = [
  {
    name: "edit",
    run: () => editBlueBubblesMessage(" m1 ", " hi ", opts),
    method: "POST",
    path: "/api/v1/message/m1/edit",
    body: { editedMessage: "hi", backwardsCompatibilityMessage: "Edited to: hi", partIndex: 0 },
    action: "edit",
    feature: "edit",
  },
  {
    name: "unsend",
    run: () => unsendBlueBubblesMessage("m1", { ...opts, partIndex: 2 }),
    method: "POST",
    path: "/api/v1/message/m1/unsend",
    body: { partIndex: 2 },
    action: "unsend",
    feature: "unsend",
  },
  {
    name: "rename",
    run: () => renameBlueBubblesChat("c;1", " Name ", opts),
    method: "PUT",
    path: "/api/v1/chat/c%3B1",
    body: { displayName: " Name " },
    action: "rename",
    feature: "renameGroup",
  },
  {
    name: "add participant",
    run: () => addBlueBubblesParticipant("c1", " +1 ", opts),
    method: "POST",
    path: "/api/v1/chat/c1/participant",
    body: { address: "+1" },
    action: "addParticipant",
    feature: "addParticipant",
  },
  {
    name: "remove participant",
    run: () => removeBlueBubblesParticipant("c1", "+1", opts),
    method: "DELETE",
    path: "/api/v1/chat/c1/participant",
    body: { address: "+1" },
    action: "removeParticipant",
    feature: "removeParticipant",
  },
  {
    name: "leave",
    run: () => leaveBlueBubblesChat("c1", opts),
    method: "POST",
    path: "/api/v1/chat/c1/leave",
    action: "leaveChat",
    feature: "leaveGroup",
  },
  {
    name: "reaction",
    run: () =>
      sendBlueBubblesReaction({ chatGuid: " c1 ", messageGuid: " m1 ", emoji: "love", opts }),
    method: "POST",
    path: "/api/v1/message/react",
    body: { chatGuid: "c1", selectedMessageGuid: "m1", reaction: "love", partIndex: 0 },
    action: "reaction",
    feature: "reaction",
  },
];

describe("regression: BlueBubbles private API calls keep their request and errors", () => {
  it.each(calls)("$name", async ({ run, method, path, body, action, feature }) => {
    mockFetch.mockResolvedValueOnce({ ok: true });
    await run();
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).pathname).toBe(path);
    expect(init.method).toBe(method);
    expect(init.body).toBe(body === undefined ? undefined : JSON.stringify(body));

    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, text: async () => "" });
    await expect(run()).rejects.toThrow(`BlueBubbles ${action} failed (500): unknown`);

    mockFetch.mockClear();
    privateApiStatus.mockReturnValueOnce(false);
    await expect(run()).rejects.toThrow(`BlueBubbles ${feature} requires Private API`);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("regression: a reaction failure keeps its status when the error text cannot be read", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      text: () => Promise.reject(new Error("aborted")),
    });
    await expect(
      sendBlueBubblesReaction({ chatGuid: "c1", messageGuid: "m1", emoji: "love", opts }),
    ).rejects.toThrow("BlueBubbles reaction failed (502): unknown");
  });

  it("skips silently without a feature name", async () => {
    privateApiStatus.mockReturnValueOnce(false);
    await expect(markBlueBubblesChatRead("c1", opts)).resolves.toBeUndefined();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("names the action and field for blank arguments", async () => {
    await expect(leaveBlueBubblesChat(" ", opts)).rejects.toThrow(
      "BlueBubbles leaveChat requires chatGuid",
    );
    await expect(editBlueBubblesMessage("m1", " ", opts)).rejects.toThrow(
      "BlueBubbles edit requires newText",
    );
    await expect(removeBlueBubblesParticipant("c1", "", opts)).rejects.toThrow(
      "BlueBubbles removeParticipant requires address",
    );
  });
});
