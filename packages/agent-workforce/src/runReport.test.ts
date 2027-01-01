import { describe, expect, it } from "vitest";
import { readJsonResponse } from "./fetchJson.js";
import { foldDueWork, workforceRunReport } from "./runReport.js";

describe("workforceRunReport", () => {
  it("a grant review that waits, was declined or failed is a blocked run, never accepted on a person's behalf", () => {
    for (const grants of ["pending", "declined", "failed"]) {
      expect(workforceRunReport({ grants, assignments: [] }).status).toBe("failed");
    }
    expect(workforceRunReport({ grants: "pending", assignments: [] }).detail).toMatch(/waits for a person/);
  });

  it("a failed assignment fails the run and counts it", () => {
    expect(workforceRunReport({ grants: "accepted", assignments: [{ status: "done" }, { status: "failed" }] })).toEqual({ status: "failed", detail: "1 of 2 assignments failed" });
  });

  it("finished assignments succeed, singular and plural", () => {
    expect(workforceRunReport({ assignments: [{ status: "done" }] }).detail).toBe("the workforce finished 1 assignment");
    expect(workforceRunReport({ assignments: [{ status: "done" }, { status: "done" }] }).detail).toBe("the workforce finished 2 assignments");
  });
});

describe("foldDueWork", () => {
  const played = { status: "succeeded" as const, detail: "the workforce finished 2 assignments" };

  it("regression: one fold serves the board's due objects and the container's directed agents", () => {
    expect(foldDueWork(played, { ran: 2, total: 2, failures: [], noun: "object", verb: "ran" }).detail).toBe("the workforce finished 2 assignments; 2 scheduled objects ran");
    expect(foldDueWork(played, { ran: 1, total: 1, failures: [], noun: "agent", verb: "directed" }).detail).toBe("the workforce finished 2 assignments; 1 scheduled agent directed");
  });

  it("failures fail the run by name", () => {
    expect(foldDueWork(played, { ran: 1, total: 2, failures: ["a: nope"], noun: "agent", verb: "directed" }))
      .toEqual({ status: "failed", detail: "the workforce finished 2 assignments; 1 of 2 scheduled agents failed: a: nope" });
  });

  it("nothing run and nothing failed leaves the report alone, unless the caller wants zero said", () => {
    expect(foldDueWork(played, { ran: 0, total: 0, failures: [], noun: "agent", verb: "directed" })).toBe(played);
    expect(foldDueWork(played, { ran: 0, total: 1, failures: [], noun: "object", verb: "ran", always: true }).detail).toMatch(/0 scheduled objects ran/);
  });

  it("regression: skipped work is said with its reason and fails nothing", () => {
    expect(foldDueWork(played, { ran: 0, total: 0, failures: [], skipped: ["a: not theirs to run"], noun: "agent", verb: "ran" }))
      .toEqual({ status: "succeeded", detail: "the workforce finished 2 assignments; 1 scheduled agent skipped: a: not theirs to run" });
  });

  it("a run that already failed stays failed", () => {
    expect(foldDueWork({ status: "failed", detail: "x" }, { ran: 1, total: 1, failures: [], noun: "agent", verb: "directed" }).status).toBe("failed");
  });
});

describe("readJsonResponse", () => {
  const res = (status: number, text: string) => ({ status, text: async () => text });

  it("regression: an empty body is null, JSON is parsed, and a non-JSON body throws with the status (never a bare SyntaxError)", async () => {
    expect(await readJsonResponse(res(204, ""))).toEqual({ status: 204, body: null });
    expect(await readJsonResponse(res(200, '{"a":1}'))).toEqual({ status: 200, body: { a: 1 } });
    await expect(readJsonResponse(res(502, "<html>"))).rejects.toThrow(/answered 502 with a body that is not JSON/);
  });
});
