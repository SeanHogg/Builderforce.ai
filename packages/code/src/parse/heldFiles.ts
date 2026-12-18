/**
 * The ONE per-file holder behind every incremental symbol index: what was extracted from each file,
 * keyed by its repo-relative path, with the STAMP it was extracted at. A file is re-extracted only
 * when its stamp changes (`isCurrent`), and a refresh drops what the tree no longer has (`retainOnly`).
 *
 * Users: the repo map (`graph/repoMapIndex.ts`, stamped by content revision) and the editor's
 * definition index (`@builderforce/agent-tools/node-symbols`, stamped by mtime + size, its snapshot
 * format unchanged). The entry shape and the stamp are each user's own; the holding is shared.
 */

export class HeldFiles<Entry, Stamp> {
  private readonly entries = new Map<string, Entry>();

  /** `current(held, stamp)`: whether `held` was extracted at `stamp` (so need not be again). */
  constructor(private readonly current: (held: Entry, stamp: Stamp) => boolean) {}

  get size(): number {
    return this.entries.size;
  }

  get(path: string): Entry | undefined {
    return this.entries.get(path);
  }

  /** True when `path` is held and was extracted at `stamp`. */
  isCurrent(path: string, stamp: Stamp): boolean {
    const held = this.entries.get(path);
    return held !== undefined && this.current(held, stamp);
  }

  set(path: string, entry: Entry): void {
    this.entries.set(path, entry);
  }

  delete(path: string): boolean {
    return this.entries.delete(path);
  }

  keys(): IterableIterator<string> {
    return this.entries.keys();
  }

  /** Drop every held path not in `keep`; returns the dropped paths. */
  retainOnly(keep: ReadonlySet<string>): string[] {
    const dropped: string[] = [];
    for (const path of [...this.entries.keys()]) {
      if (keep.has(path)) continue;
      this.entries.delete(path);
      dropped.push(path);
    }
    return dropped;
  }

  [Symbol.iterator](): IterableIterator<[string, Entry]> {
    return this.entries[Symbol.iterator]();
  }
}
