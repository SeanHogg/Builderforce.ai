import { describe, expect, it } from "vitest";
import { recallFactSnapshot } from "./projectFactSnapshot";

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
});
