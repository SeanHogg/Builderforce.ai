import { afterEach, beforeEach, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ signedIn: true, connected: true }));
vi.mock("vscode", () => ({
  l10n: { t: (message: string, ...args: unknown[]) => message.replace(/\{(\d)\}/g, (_all, n: string) => String(args[Number(n)])) },
  Disposable: { from: (...all: { dispose(): void }[]) => ({ dispose: () => all.forEach((one) => one.dispose()) }) },
}));
vi.mock("../diagnostics/errorReporter", () => ({ reportExtensionError: vi.fn(async () => undefined) }));
vi.mock("../platform/platformPolicy", () => ({ allowsBackgroundPlatformRequests: () => account.signedIn && account.connected }));
vi.mock("../tools/capabilityContext", () => ({ currentCapabilities: () => ({ inbox: account.signedIn }) }));
vi.mock("../tickets/inboxTree", () => ({ InboxQuickActionsProvider: class {} }));

import { reportExtensionError } from "../diagnostics/errorReporter";
import { BADGE_RECOUNT_MS, createLauncherBadge } from "./launcherBadge";

/** A list whose count is known only once it was read, as the real ones are. */
function list(countName: "pendingCount" | "liveCount") {
  const listeners = new Set<() => void>();
  const on = (listener: () => void) => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; };
  const source = {
    waiting: 0,
    [countName]: 0,
    getChildren: vi.fn(async (): Promise<unknown[]> => { (source as Record<string, unknown>)[countName] = source.waiting; return []; }),
    onDidChangeTreeData: on,
    fire: () => listeners.forEach((listener) => listener()),
    listeners,
  };
  return source;
}

function setup(total = 0) {
  const approvals = list("pendingCount");
  const meetings = list("liveCount");
  const changes = { total, onDidChange: () => ({ dispose: () => undefined }) };
  const shown: ({ value: number; tooltip: string } | undefined)[] = [];
  const badge = createLauncherBadge({ approvals, meetings, changes } as never, (next) => { shown.push(next); });
  return { approvals, meetings, badge, last: () => shown.at(-1), settle: () => vi.advanceTimersByTimeAsync(BADGE_RECOUNT_MS) };
}

beforeEach(() => { vi.useFakeTimers(); account.signedIn = account.connected = true; vi.mocked(reportExtensionError).mockClear(); });
afterEach(() => { vi.useRealTimers(); });

it("regression: the icon counts a new request and a live meeting while the World is closed", async () => {
  const world = setup(2);
  await world.settle();
  expect(world.last()).toMatchObject({ value: 2 });
  world.approvals.waiting = 1;
  world.meetings.waiting = 1;
  // One list says it changed; both are counted.
  world.approvals.fire();
  await world.settle();
  expect(world.last()).toEqual({ value: 4, tooltip: "2 uncommitted file(s) waiting for review\n1 requests need you · 1 meetings live" });
});

it("regression: signing out takes the account's count off at once, and asks the account nothing", async () => {
  const world = setup();
  world.approvals.waiting = 3;
  world.approvals.fire();
  await world.settle();
  expect(world.last()?.value).toBe(3);
  world.approvals.getChildren.mockClear();
  account.signedIn = false;
  world.approvals.fire();
  expect(world.last()).toBeUndefined();
  await world.settle();
  expect(world.last()).toBeUndefined();
  expect(world.approvals.getChildren).not.toHaveBeenCalled();
});

it("counts a burst of changes once, and asks for nothing without a change", async () => {
  const world = setup();
  await world.settle();
  world.approvals.getChildren.mockClear();
  for (let n = 0; n < 5; n++) world.meetings.fire();
  await world.settle();
  // The first at once, the rest together when the window closes.
  expect(world.approvals.getChildren.mock.calls.length).toBeLessThanOrEqual(2);
  await world.settle();
  world.approvals.getChildren.mockClear();
  await vi.advanceTimersByTimeAsync(BADGE_RECOUNT_MS * 20);
  expect(world.approvals.getChildren).not.toHaveBeenCalled();
});

it("reports a list that could not be counted, and still counts the other", async () => {
  const world = setup();
  await world.settle();
  world.meetings.getChildren.mockRejectedValue(new Error("offline"));
  world.approvals.waiting = 1;
  world.approvals.fire();
  await world.settle();
  expect(reportExtensionError).toHaveBeenCalledWith(expect.any(Error), { operation: "world:badge" });
  expect(world.last()?.value).toBe(1);
  world.badge.dispose();
  expect(world.approvals.listeners.size + world.meetings.listeners.size).toBe(0);
});
