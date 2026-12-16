/**
 * Reads files AT A COMMIT through ONE `git cat-file --batch` process: the repository's committed tree, race-free even
 * while a run edits the working tree. {@link BatchBlobParser} is the pure half (git's `<sha> <type> <size>\n<bytes>\n`
 * framing, answered in request order); {@link spawnBlobReader} is the thin process glue.
 */
import { spawn } from "node:child_process";
import { gitStartTurn } from "@builderforce/agent-tools/node-git-start-gate";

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

/** The slice of the `git cat-file --batch` child the reader drives (a test injects its own). */
export interface BatchProcess {
  stdout: { on(event: "data", listener: (chunk: Buffer) => void): unknown };
  stdin: { write(text: string): unknown; end(): unknown; on(event: "error", listener: (error: Error) => void): unknown };
  on(event: "error", listener: (error: Error) => void): unknown;
  on(event: "close", listener: () => void): unknown;
}

export interface BlobReaderDeps {
  /** The host's ONE git start gate by default (DEFER-G023). */
  startTurn?: () => Promise<void>;
  spawnBatch?: (cwd: string) => BatchProcess;
}

const spawnCatFileBatch = (cwd: string): BatchProcess =>
  spawn("git", ["cat-file", "--batch"], { cwd, windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });

/**
 * One batch process in `root` reading `<commit>:<path>`. A path holding a newline cannot be asked for and reads as absent.
 * The process starts LAZILY, on the first read, after its turn of the git start gate (DEFER-G023): building a reader spawns
 * nothing, and a reader closed before any read never starts git. Requests are written in read order once the child is up.
 */
export function spawnBlobReader(root: string, commit: string, onError: (error: unknown) => void, deps: BlobReaderDeps = {}): BlobReader {
  const parser = new BatchBlobParser();
  const startTurn = deps.startTurn ?? gitStartTurn;
  const spawnBatch = deps.spawnBatch ?? spawnCatFileBatch;
  let closed = false;
  // Set once the process can answer nothing more (it failed to start, errored or closed): every request still waiting was
  // ended, and a later read resolves absent at once instead of waiting on a parser nothing will ever feed.
  let dead = false;
  const die = (): void => { dead = true; parser.end(); };
  let started: Promise<BatchProcess | undefined> | undefined;
  const start = (): Promise<BatchProcess | undefined> => started ??= startTurn().then(() => {
    const child = spawnBatch(root);
    child.stdout.on("data", (chunk: Buffer) => parser.push(chunk));
    child.on("error", (error) => { onError(error); die(); });
    child.on("close", () => die());
    child.stdin.on("error", (error) => { onError(error); die(); });
    return child;
  }).catch((error: unknown) => {
    // A spawn that throws (a bad cwd), or a gate that rejects, is reported; every request waiting on it reads as absent.
    onError(error);
    die();
    return undefined;
  });
  return {
    read: (path) => {
      if (closed || dead || path.includes("\n")) return Promise.resolve(undefined);
      const answer = parser.expect();
      void start().then((child) => {
        if (child && !dead) child.stdin.write(`${commit}:${path}\n`);
        else die(); // no process to ask: this request (and any other waiting) reads as absent
      });
      return answer;
    },
    // Ends stdin after the writes already queued (their `.then`s were registered first), so git still answers them.
    close: () => {
      closed = true;
      void started?.then((child) => { child?.stdin.end(); });
    },
  };
}
