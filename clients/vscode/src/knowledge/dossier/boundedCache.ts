/**
 * A small least-recently-used map: at most `keep` entries, the oldest dropped first. The dossier holds derived data
 * (a root's history per head sha, finished dossiers) and must never grow without bound on the extension host (AE-G077).
 * Value-generic on purpose: `ViewGraphCache` is graph-shaped and `ResearchLru` stores strings only. Pure; never imports `vscode`.
 */
export class BoundedCache<V> {
  private readonly held = new Map<string, V>();

  constructor(private readonly keep: number) {}

  get(key: string): V | undefined {
    const value = this.held.get(key);
    if (value === undefined) return undefined;
    // Touched: re-inserted so Map order stays least recently used first.
    this.held.delete(key);
    this.held.set(key, value);
    return value;
  }

  set(key: string, value: V): void {
    this.held.delete(key);
    this.held.set(key, value);
    while (this.held.size > this.keep) {
      const oldest = this.held.keys().next();
      if (oldest.done) break;
      this.held.delete(oldest.value);
    }
  }

  get size(): number {
    return this.held.size;
  }
}
