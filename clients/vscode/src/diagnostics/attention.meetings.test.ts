import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  EventEmitter: class {
    private readonly listeners = new Set<() => void>();
    event = (listener: () => void) => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; };
    fire() { for (const listener of this.listeners) listener(); }
    dispose() { this.listeners.clear(); }
  },
  window: { state: { focused: true, active: true }, onDidChangeWindowState: () => ({ dispose: () => undefined }) },
}));
const getAttention = vi.hoisted(() => vi.fn());
vi.mock("../bfApi", () => ({ getAttention }));
vi.mock("../project/projectState", () => ({ getSelectedProject: () => undefined }));
vi.mock("../platform/platformPolicy", () => ({
  allowsBackgroundPlatformRequests: () => true, platformPolicyResolved: async () => undefined, platformPolicy: () => ({ subscribe: () => () => undefined }),
}));

import { AttentionPoller } from "./attention";

const answer = (meetings?: string) => ({ tasks: {}, chats: {}, counts: { running: 0, awaiting: 0 }, ...(meetings ? { meetings } : {}) });
const IDLE_MS = 60_000;

beforeEach(() => { vi.useFakeTimers(); getAttention.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

it("regression: says a meeting moved on the poll that sees it, with no other change and no request of its own", async () => {
  const poller = new AttentionPoller({} as never);
  const changed = vi.fn();
  const moved = vi.fn();
  poller.onMeetingsChange(moved);
  getAttention.mockResolvedValue(answer("one"));
  poller.start();
  await vi.advanceTimersByTimeAsync(0);
  poller.onDidChange(changed);
  await vi.advanceTimersByTimeAsync(IDLE_MS);
  expect(getAttention).toHaveBeenCalledTimes(2);
  expect(moved).not.toHaveBeenCalled();

  getAttention.mockResolvedValue(answer("two"));
  await vi.advanceTimersByTimeAsync(2 * IDLE_MS);
  expect(moved).toHaveBeenCalledTimes(1);
  expect(changed).not.toHaveBeenCalled();
  expect(getAttention).toHaveBeenCalledTimes(4);

  // An older gateway says nothing of meetings: that is not a change.
  getAttention.mockResolvedValue(answer());
  await vi.advanceTimersByTimeAsync(IDLE_MS);
  expect(moved).toHaveBeenCalledTimes(1);
  poller.dispose();
});
