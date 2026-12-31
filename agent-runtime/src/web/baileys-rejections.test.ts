import process from "node:process";
import { promiseTimeout } from "@whiskeysockets/baileys";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { installUnhandledRejectionHandler } from "../infra/unhandled-rejections.js";
import { isFailedBaileysRequest, tolerateFailedBaileysRequests } from "./baileys-rejections.js";

const { logWarnMock } = vi.hoisted(() => ({ logWarnMock: vi.fn() }));
vi.mock("../logger.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../logger.js")>()),
  logWarn: logWarnMock,
}));

const boom = (statusCode: number, stack?: string) =>
  Object.assign(new Error("Timed Out"), {
    isBoom: true,
    output: { statusCode },
    ...(stack === undefined ? {} : { stack }),
  });

const stackFrom = (...frames: string[]) =>
  ["Error: Timed Out", ...frames.map((frame) => `    at ${frame}`)].join("\n");

/** The error Baileys itself creates when a request gets no answer. */
const realTimeout = () =>
  promiseTimeout(1, () => {}).then(
    () => undefined,
    (err: unknown) => err,
  );

describe("failed Baileys requests", () => {
  beforeAll(() => {
    installUnhandledRejectionHandler();
    tolerateFailedBaileysRequests();
  });

  beforeEach(() => {
    logWarnMock.mockClear();
    vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("regression: a request that times out inside Baileys is logged and does not end the gateway", async () => {
    // Baileys 7.0+ fetches the group list from a handler nobody awaits; its 408 used to stop every channel.
    const err = await realTimeout();
    expect(err).toMatchObject({ isBoom: true, output: { statusCode: 408 } });

    process.emit("unhandledRejection", err, Promise.resolve());

    expect(process.exit).not.toHaveBeenCalled();
    expect(logWarnMock).toHaveBeenCalledTimes(1);
    expect(logWarnMock.mock.calls[0]?.[0]).toContain("Timed Out");
  });

  it("the same status from other code still ends the process", async () => {
    process.emit("unhandledRejection", boom(408), Promise.resolve());

    await vi.waitFor(() => expect(process.exit).toHaveBeenCalledWith(1));
    expect(logWarnMock).not.toHaveBeenCalled();
  });

  it("does not match an error our code creates while Baileys calls it", async () => {
    const ours = await promiseTimeout(1000, (_resolve, reject) => reject(boom(408))).then(
      () => undefined,
      (err: unknown) => err,
    );
    expect(isFailedBaileysRequest(ours)).toBe(false);
  });

  it.each([
    [
      "an npm install on Windows",
      "file:///C:/app/node_modules/@whiskeysockets/baileys/lib/Socket/socket.js:80:19",
    ],
    ["a Windows path", "C:\\app\\node_modules\\@whiskeysockets\\baileys\\lib\\a.js:80:19"],
    [
      "a pnpm install",
      "file:///app/node_modules/.pnpm/@whiskeysockets+baileys@7.3.0/node_modules/@whiskeysockets/baileys/lib/a.js:1:1",
    ],
  ])("knows Baileys as the origin in %s", (_name, location) => {
    const stack = stackFrom(
      "new Boom (/app/node_modules/@hapi/boom/lib/index.js:10:5)",
      "process.processTimers (node:internal/timers:541:7)",
      `sendRawMessage (${location})`,
      "ours (file:///app/dist/index.js:1:1)",
    );
    expect(isFailedBaileysRequest(boom(428, stack))).toBe(true);
  });

  it("regression: an error answer to a request nobody awaits is tolerated, from Baileys only", () => {
    // The group list after a "dirty" notice: the server may refuse it, and Baileys rejects with a 500.
    const refused = (file: string) => boom(500, stackFrom(`assertNodeErrorFree (${file}:1:1)`));
    expect(
      isFailedBaileysRequest(
        refused("file:///app/node_modules/@whiskeysockets/baileys/lib/WABinary/generic-utils.js"),
      ),
    ).toBe(true);
    expect(isFailedBaileysRequest(refused("file:///app/dist/index.js"))).toBe(false);
  });

  it("leaves other Baileys failures and non-Boom errors alone", () => {
    const stack = stackFrom(
      "query (file:///app/node_modules/@whiskeysockets/baileys/lib/Socket/socket.js:1:1)",
    );
    expect(isFailedBaileysRequest(boom(400, stack))).toBe(false);
    expect(isFailedBaileysRequest(boom(401, stack))).toBe(false);
    expect(isFailedBaileysRequest(Object.assign(new Error("x"), { status: 408, stack }))).toBe(false);
    expect(isFailedBaileysRequest(undefined)).toBe(false);
  });
});
