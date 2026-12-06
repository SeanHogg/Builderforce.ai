import { describe, expect, it } from "vitest";
import { BatchBlobParser } from "./gitBlobReader";

const frame = (text: string): Buffer => Buffer.from(`${"a".repeat(40)} blob ${Buffer.byteLength(text)}\n${text}\n`);

describe("BatchBlobParser", () => {
  it("answers requests in order, including a frame split across chunks and a multi-byte body", async () => {
    const parser = new BatchBlobParser();
    const [a, b] = [parser.expect(), parser.expect()];
    const all = Buffer.concat([frame("héllo\nworld"), frame("two")]);
    parser.push(all.subarray(0, 10));
    parser.push(all.subarray(10, 60));
    parser.push(all.subarray(60));
    expect(await a).toBe("héllo\nworld");
    expect(await b).toBe("two");
  });

  it("answers a missing object with undefined and keeps the framing", async () => {
    const parser = new BatchBlobParser();
    const [a, b] = [parser.expect(), parser.expect()];
    parser.push(Buffer.concat([Buffer.from("HEAD:gone.ts missing\n"), frame("x")]));
    expect(await a).toBeUndefined();
    expect(await b).toBe("x");
  });

  it("an empty blob is an empty string, and end() releases waiters with undefined", async () => {
    const parser = new BatchBlobParser();
    const empty = parser.expect();
    parser.push(frame(""));
    expect(await empty).toBe("");
    const pending = parser.expect();
    parser.end();
    expect(await pending).toBeUndefined();
  });
});
