import { describe, expect, it } from "vitest";
import { createEditorPushGate } from "./editorPushPermit";

const tokenFor = (role: string) => `h.${btoa(JSON.stringify({ role }))}.s`;

describe("createEditorPushGate", () => {
  it("takes the scope from the token's role", async () => {
    const scopeOf = async (role: string) => (await createEditorPushGate(async () => tokenFor(role))()).scope;
    expect(await scopeOf("developer")).toBe("all");
    expect(await scopeOf("contributor")).toBe("boards");
    expect(await scopeOf("viewer")).toBe("none");
  });

  it("leaves a token that names no role to the server", async () => {
    expect((await createEditorPushGate(async () => "opaque")()).scope).toBe("all");
  });

  it("steps down after a refusal until the token changes", async () => {
    let token = tokenFor("developer");
    const permit = createEditorPushGate(async () => token);
    (await permit()).refused();
    expect((await permit()).scope).toBe("boards");
    token = tokenFor("manager");
    expect((await permit()).scope).toBe("all");
  });
});
