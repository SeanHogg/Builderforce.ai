/** unionFind.ts - disjoint sets over 0..n-1, for merging near-duplicate candidates into groups. Pure. */

export class UnionFind {
  private readonly parent: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) root = this.parent[root]!;
    for (let cur = x; this.parent[cur] !== root;) {
      const next = this.parent[cur]!;
      this.parent[cur] = root;
      cur = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a), rb = this.find(b);
    if (ra === rb) return;
    // The lower index stays the root, so the result does not depend on call order.
    if (ra < rb) this.parent[rb] = ra; else this.parent[ra] = rb;
  }
}
