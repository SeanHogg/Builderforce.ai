/** Explicit workload instrumentation. Count only events reported by the workload.
 * Query shapes are opaque caller IDs. Never include SQL or parameters in reports. */
export class PerformanceMeter {
  private shapes = new Set<string>();
  private active = 0;
  private counts = { allocatedBytes: 0, peakBytes: 0, retainedBytes: 0, dbQueries: 0, dbWrites: 0,
    repeatedQueries: 0, fullScans: 0, cacheHits: 0, cacheMisses: 0, operations: 0, peakConcurrency: 0 };

  record(event: string, value?: unknown) {
    const c = this.counts;
    if (event === "allocate" || event === "free") {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid byte count");
      if (event === "allocate") {
        if (!Number.isSafeInteger(c.allocatedBytes + value)) throw new Error("Allocation overflow");
        c.allocatedBytes += value;
        c.retainedBytes += value;
        c.peakBytes = Math.max(c.peakBytes,c.retainedBytes);
      } else {
        if (value > c.retainedBytes) throw new Error("Release exceeds tracked bytes");
        c.retainedBytes -= value;
      }
    } else if (event === "query" || event === "write") {
      if (typeof value !== "string" || !value.length || value.length > 100) throw new Error("Expected query shape ID");
      if (this.shapes.has(value)) c.repeatedQueries++;
      this.shapes.add(value);
      c.dbQueries++;
      if (event === "write") c.dbWrites++;
    } else {
      if (value !== undefined) throw new Error("Unexpected event value");
      switch (event) {
        case "start": c.peakConcurrency = Math.max(++this.active,c.peakConcurrency); break;
        case "end": if (!this.active) throw new Error("Unmatched end"); this.active--; break;
        case "hit": c.cacheHits++; break;
        case "miss": c.cacheMisses++; break;
        case "scan": c.fullScans++; break;
        case "op": c.operations++; break;
        default: throw new Error("Unknown performance event");
      }
    }
  }
  snapshot() {
    if (this.active) throw new Error("Unfinished concurrent work");
    return { ...this.counts };
  }
}

export function measureEvents(events: unknown) {
  if (!Array.isArray(events) || !events.length || events.length > 4096) throw new Error("Expected 1–4096 events");
  const meter = new PerformanceMeter();
  for (const row of events) {
    if (!Array.isArray(row) || row.length < 1 || row.length > 2 || typeof row[0] !== "string") throw new Error("Invalid event");
    meter.record(row[0],row[1]);
  }
  return meter.snapshot();
}
