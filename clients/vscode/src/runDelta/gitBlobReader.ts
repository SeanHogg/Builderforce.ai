/**
 * Reads files AT A COMMIT through ONE `git cat-file --batch` process: the repository's committed tree, race-free even
 * while a run edits the working tree. {@link BatchBlobParser} is the pure half (git's `<sha> <type> <size>\n<bytes>\n`
 * framing, answered in request order); {@link spawnBlobReader} is the thin process glue.
 */
import { spawn } from "node:child_process";

/** Answers, in request order, the blobs `git cat-file --batch` prints. */
export class BatchBlobParser {
  private buffer: Buffer = Buffer.alloc(0);
  private readonly waiting: Array<(text: string | undefined) => void> = [];

  /** The next answer to arrive resolves with this request: the blob's text, or undefined when git has no such object. */
  expect(): Promise<string | undefined> {
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  push(chunk: Buffer): void {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const eol = this.buffer.indexOf(0x0a);
      if (eol < 0 || this.waiting.length === 0) return;
      const header = this.buffer.subarray(0, eol).toString("utf8");
      const size = /^[0-9a-f]+ \S+ (\d+)$/.exec(header)?.[1];
      if (size === undefined) {
        // `<name> missing` (or any non-object line): this request has no blob.
        this.buffer = this.buffer.subarray(eol + 1);
        this.waiting.shift()!(undefined);
        continue;
      }
      const end = eol + 1 + Number(size);
      if (this.buffer.length < end + 1) return; // the body and its trailing LF have not all arrived
      const body = this.buffer.subarray(eol + 1, end).toString("utf8");
      this.buffer = this.buffer.subarray(end + 1);
      this.waiting.shift()!(body);
    }
  }

  /** The process ended: every request still waiting has no answer. */
  end(): void {
    for (const resolve of this.waiting.splice(0)) resolve(undefined);
  }
}

export interface BlobReader {
  /** The file's text at the commit, or undefined when it is not there. */
  read(path: string): Promise<string | undefined>;
  close(): void;
}

/** One batch process in `root` reading `<commit>:<path>`. A path holding a newline cannot be asked for and reads as absent. */
export function spawnBlobReader(root: string, commit: string, onError: (error: unknown) => void): BlobReader {
  const parser = new BatchBlobParser();
  const child = spawn("git", ["cat-file", "--batch"], { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  child.stdout.on("data", (chunk: Buffer) => parser.push(chunk));
  child.on("error", (error) => { onError(error); parser.end(); });
  child.on("close", () => parser.end());
  child.stdin.on("error", (error) => { onError(error); parser.end(); });
  return {
    read: (path) => {
      if (path.includes("\n")) return Promise.resolve(undefined);
      const answer = parser.expect();
      child.stdin.write(`${commit}:${path}\n`);
      return answer;
    },
    close: () => { child.stdin.end(); },
  };
}
