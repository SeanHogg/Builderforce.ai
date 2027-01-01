import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformCallError } from "../fetchJson.js";
import type { SessionAgentRunReport } from "./contract.js";
import { BATCH_MS, createRunReporter, HEARTBEAT_MS, type RunReporterDeps } from "./runReporter.js";

const RUNNING: SessionAgentRunReport = { status: "running", accepted: true, controls: [] };
const note = (title: string) => ({ type: "note" as const, title });

function setup() {
  const send = vi.fn<RunReporterDeps["send"]>(async () => RUNNING);
  const deps = { send, onMessage: vi.fn(async (_message: string): Promise<void> => undefined), onUnread: vi.fn(), onEnded: vi.fn(), onStored: vi.fn(), onDropped: vi.fn() };
  return { ...deps, reporter: createRunReporter(deps) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("createRunReporter", () => {
  it("sends what happened in one batch, and a report with nothing in it as the heartbeat", async () => {
    const { send, reporter, onStored } = setup();
    reporter.push(note("one"));
    reporter.push(note("two"));
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].map(({ title }) => title)).toEqual(["one", "two"]);
    expect(onStored).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(send).toHaveBeenLastCalledWith([], []);
    expect(onStored).toHaveBeenCalledOnce();
    reporter.stop();
  });

  it("a busy agent cannot put a report off", async () => {
    const { send, reporter } = setup();
    reporter.push(note("one"));
    await vi.advanceTimersByTimeAsync(BATCH_MS - 100);
    reporter.push(note("two"));
    await vi.advanceTimersByTimeAsync(100);
    expect(send).toHaveBeenCalledOnce();
    reporter.stop();
  });

  it("hands a message over once, and acknowledges it in the next report", async () => {
    const { send, reporter, onMessage } = setup();
    send.mockResolvedValue({ ...RUNNING, controls: [{ id: 3, message: "Shorter" }] });
    await reporter.flush();
    await reporter.flush();
    expect(onMessage).toHaveBeenCalledOnce();
    expect(onMessage).toHaveBeenCalledWith("Shorter");
    expect(send.mock.calls[1]![1]).toEqual([3]);
    reporter.stop();
  });

  it("regression: a message the agent cannot take is no failed report: it is acknowledged, and said to be unread", async () => {
    const { send, reporter, onMessage, onUnread, onEnded } = setup();
    // An error with a status, as the API's own refusals have: it must not read as the API refusing the host.
    const refused = new PlatformCallError("the agent is done", 404, null);
    onMessage.mockRejectedValueOnce(refused);
    send.mockResolvedValueOnce({ ...RUNNING, controls: [{ id: 3, message: "Shorter" }, { id: 4, message: "In euros" }] });
    expect(await reporter.flush()).toBe(true);
    expect(onUnread).toHaveBeenCalledExactlyOnceWith("Shorter", refused);
    expect(onMessage).toHaveBeenLastCalledWith("In euros");
    await reporter.flush();
    expect(send.mock.calls[1]![1]).toEqual([3, 4]);
    expect(onEnded).not.toHaveBeenCalled();
    reporter.stop();
  });

  it("stops the agent when the run is over, and reports nothing after", async () => {
    const { send, reporter, onEnded } = setup();
    send.mockResolvedValue({ ...RUNNING, status: "cancelled" });
    await reporter.flush();
    expect(onEnded).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 2);
    expect(send).toHaveBeenCalledOnce();
  });

  it("keeps events through a failed report and sends them again under the same ids", async () => {
    const { send, reporter, onEnded } = setup();
    send.mockRejectedValueOnce(new PlatformCallError("down", 503, null));
    reporter.push(note("one"));
    await reporter.flush();
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(send.mock.calls[1]![0]).toEqual(send.mock.calls[0]![0]);
    expect(onEnded).not.toHaveBeenCalled();
    reporter.stop();
  });

  it("regression: events a full run did not keep are reported as dropped, not taken for stored, and the run goes on", async () => {
    const { send, reporter, onDropped, onStored, onEnded } = setup();
    send.mockResolvedValueOnce({ ...RUNNING, accepted: false });
    reporter.push(note("one"));
    await reporter.flush();
    expect(onDropped).toHaveBeenCalledOnce();
    expect(onDropped).toHaveBeenCalledWith([expect.objectContaining({ title: "one" })]);
    expect(onStored).not.toHaveBeenCalled();
    expect(onEnded).not.toHaveBeenCalled();
    await reporter.flush();
    expect(send).toHaveBeenLastCalledWith([], []);
    reporter.stop();
  });

  it("an answer that will not change ends it", async () => {
    const { send, reporter, onEnded } = setup();
    send.mockRejectedValueOnce(new PlatformCallError("not yours", 403, null));
    await reporter.flush();
    expect(onEnded).toHaveBeenCalledOnce();
  });

  it("regression: a refused report is not taken for a run that is over", async () => {
    const refused = setup();
    refused.send.mockRejectedValueOnce(new PlatformCallError("signed out", 401, null));
    await refused.reporter.flush();
    expect(refused.onEnded).toHaveBeenCalledExactlyOnceWith("refused");
    const over = setup();
    over.send.mockResolvedValue({ ...RUNNING, status: "cancelled" });
    await over.reporter.flush();
    expect(over.onEnded).toHaveBeenCalledExactlyOnceWith("over");
  });

  it("regression: a flush says whether the report went out, and what still waits", async () => {
    const { send, reporter } = setup();
    send.mockRejectedValueOnce(new PlatformCallError("down", 503, null));
    for (let index = 0; index < 150; index += 1) reporter.push(note(`step ${index}`));
    expect(await reporter.flush()).toBe(false);
    expect(reporter.pending()).toBe(150);
    expect(await reporter.flush()).toBe(true);
    expect(reporter.pending()).toBe(50);
    reporter.stop();
    expect(reporter.pending()).toBe(0);
  });
});
