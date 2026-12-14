import nodeFs from "node:fs";
import nodePath from "node:path";
import type { LocalFirstDelta, LocalFirstSnapshot } from "@builderforce/local-first";
import { fsyncDirectory } from "./localFirstAtomicFile";
import type { NodeJournalIo } from "./localFirstJournalTypes";
import type { PartitionCommit } from "./localFirstPartitionCommit";

interface StagedFrame {
  frame: Uint8Array;
  delta: LocalFirstDelta;
  files: Map<string, boolean>;
}

/** Hold main pointers in memory until every partition they reference has passed its own file barrier. */
export class LocalFirstPartitionBatch {
  private staged: StagedFrame[] = [];
  constructor(private readonly directory: string, private readonly commit: PartitionCommit) {}

  get size(): number { return this.staged.length; }

  async prepare(delta: LocalFirstDelta, first: boolean, snapshotAfter: (delta: LocalFirstDelta) => LocalFirstSnapshot) {
    const files = new Map<string, boolean>();
    const frame = await this.commit.prepare(delta, first, snapshotAfter, (file, created) => files.set(file, created));
    this.staged.push({ frame, delta, files });
    return frame;
  }

  /** One transaction failed while publishing its staged delta. Rebuild its siblings' working state from the disk base. */
  async undoLast(reload: () => Promise<void>, apply: (delta: LocalFirstDelta) => void) {
    this.staged.pop();
    await reload();
    for (const prior of this.staged) {
      this.commit.committed(prior.delta);
      apply(prior.delta);
    }
  }

  async appendAfterPartitionBarriers(io: NodeJournalIo) {
    const files = new Map<string, boolean>();
    for (const entry of this.staged) {
      for (const [file, created] of entry.files) files.set(file, created || files.get(file) === true);
    }
    const createdDirectories = new Set<string>();
    for (const [file, created] of files) {
      const path = nodePath.join(this.directory, file);
      const handle = await nodeFs.promises.open(path, "r+");
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      if (created) createdDirectories.add(nodePath.dirname(path));
    }
    for (const directory of createdDirectories) await fsyncDirectory(directory);
    if (createdDirectories.size) await fsyncDirectory(this.directory);
    for (const entry of this.staged) await io.append(entry.frame, { sync: false });
  }
}
