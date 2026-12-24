import { describe, expect, it } from "vitest";
import { overlayPendingProjectFacts, recallFactSnapshot } from "./projectFactSnapshot";

type Snapshot = Parameters<typeof recallFactSnapshot>[0];

const snapshot: Snapshot = {
  cached: [
    { key: "deploy-window", content: "The deploy window is Monday to Thursday." },
    { key: "invoice-pdf", content: "Invoice PDFs are stored in R2." },
    { key: "db-migrations", content: "计费服务的数据库迁移分两次部署" },
  ],
  pending: [],
};

describe("recallFactSnapshot (offline project-fact recall)", () => {
  it("regression: a query whose only overlap is stopwords returns nothing, as the cloud ranker does", () => {
    expect(recallFactSnapshot(snapshot, "what is the", 5)).toEqual([]);
  });

  it("regression: a plural question finds a singular fact with the shared tokenizer", () => {
    expect(recallFactSnapshot(snapshot, "invoices", 5).map((f) => f.key)).toEqual(["invoice-pdf"]);
  });

  it("regression: a CJK question finds the fact that contains its words", () => {
    expect(recallFactSnapshot(snapshot, "数据库迁移", 5).map((f) => f.key)).toEqual(["db-migrations"]);
  });

  it("lists the most recent facts for a blank query", () => {
    expect(recallFactSnapshot(snapshot, "  ", 2)).toHaveLength(2);
  });

  it("rejects a lone keyword in a three-term question and counts matches in the key", () => {
    expect(recallFactSnapshot(snapshot, "invoice banking refund", 5)).toEqual([]);
    expect(recallFactSnapshot(snapshot, "invoice pdf refund", 5)).toEqual([snapshot.cached[1]]);
    expect(recallFactSnapshot(snapshot, "invoice", 0)).toEqual([]);
  });

  it("fills the limit after rejecting a higher-ranked single rare term", () => {
    const good = { key: "release", content: "deploy window" };
    const cached = [
      { key: "rare", content: "zebra" }, good,
      ...Array.from({ length: 12 }, (_, i) => ({ key: String(i), content: i % 2 ? "deploy" : "window" })),
    ];
    expect(recallFactSnapshot({ cached, pending: [] }, "zebra deploy window", 1)).toEqual([good]);
  });

  it("masks stale server rows even when the pending edit no longer clears the floor", () => {
    const pending = [{ key: "release", content: "deploy", id: "1", changedAt: "2026-12-24" }];
    const server = [{ key: "release", content: "deploy window" }, { key: "other", content: "deploy window" }];
    expect(overlayPendingProjectFacts({ cached: [], pending }, server, "deploy window monday", 1)).toEqual([server[1]]);
  });
});
