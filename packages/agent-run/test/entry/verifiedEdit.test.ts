import { expect, it } from "vitest";
import { verifiedEditReply } from "../../src/policy/finish/verifiedEdit.js";
import { policyCtx, TEST_TASK } from "../support/policyContext.js";

const prompt = "Fix a.ts and b.ts, then run npm test.";
const call = { name: "run_command", id: "run", args: { command: "npm test" } };
function context() {
  const ctx = policyCtx({ task: { ...TEST_TASK, prompt }, policy: {
    ship: { mode: "leave_uncommitted", source: "project_settings", merge: "never", review: "none" },
  } });
  ctx.state.writtenPaths = ["a.ts", "b.ts"];
  return ctx;
}

it("regression: only a successful foreground check on every requested edit can close local work", () => {
  const ctx = context();
  const text = verifiedEditReply(ctx, call, { exitCode: 0 }, undefined);
  expect(text).toContain("a.ts");
  expect(text).toContain("b.ts");
  expect(text).toContain("npm test");
  expect(verifiedEditReply(ctx, call, JSON.stringify({ exitCode: 0 }), undefined)).toEqual(text);
  ctx.state.writtenPaths.pop();
  expect(verifiedEditReply(ctx, call, { exitCode: 0 }, undefined)).toBeUndefined();
});

it.each([{}, { exitCode: 1 }, { exitCode: 0, status: "running" }, { ok: false, exitCode: 0 }])(
  "rejects incomplete or failed results %j", result => {
    expect(verifiedEditReply(context(), call, result, undefined)).toBeUndefined();
  });

it("regression: never assumes publication, a different check or a follow-up has been satisfied", () => {
  const ctx = context();
  const run = () => verifiedEditReply(ctx, call, { exitCode: 0 }, undefined);
  ctx.policy.ship!.mode = "commit";
  expect(run()).toBeUndefined();
  ctx.policy.ship!.mode = "leave_uncommitted";
  ctx.task.prompt = prompt.replace("npm test", "npm run lint");
  expect(run()).toBeUndefined();
  ctx.task.prompt = prompt.replace(", then", " and show the diff, then");
  expect(run()).toBeUndefined();
  ctx.task.prompt = prompt;
  expect(verifiedEditReply(ctx, call, { exitCode: 0 }, { timedOut: true })).toBeUndefined();
  expect(verifiedEditReply({ ...ctx, messages: [{ role: "user", content: "one more change", person: true }] },
    call, { exitCode: 0 }, undefined)).toBeUndefined();
  ctx.task.ticketId = 42;
  expect(run()).toBeUndefined();
});
