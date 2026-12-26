import { describe, expect, it, vi } from "vitest";
import type * as vscode from "vscode";

vi.mock("vscode", () => ({ Uri: { joinPath: (...parts: unknown[]) => parts.join("/") } }));

import { mountSidebarWebview } from "./sidebarWebview";

function fakeView() {
  const order: string[] = [];
  const fire: { message?: (m: unknown) => void; visibility?: () => void; dispose?: () => void } = {};
  const webview = {
    options: undefined as unknown,
    onDidReceiveMessage: (cb: (m: unknown) => void) => { order.push("listener"); fire.message = cb; },
    set html(value: string) { order.push(`html:${value}`); },
  };
  const view = {
    webview,
    visible: true,
    onDidChangeVisibility: (cb: () => void) => { fire.visibility = cb; },
    onDidDispose: (cb: () => void) => { fire.dispose = cb; },
  };
  return { view, order, fire };
}

const hooks = () => ({ html: () => "page", onMessage: vi.fn(), onVisible: vi.fn(), onDispose: vi.fn() });
const ctx = { extensionUri: "ext" } as unknown as vscode.ExtensionContext;

describe("mountSidebarWebview", () => {
  it("regression: listens before it sets the html, and serves resources from media only", () => {
    const { view, order } = fakeView();
    mountSidebarWebview(view as unknown as vscode.WebviewView, ctx, hooks());
    expect(order).toEqual(["listener", "html:page"]);
    expect(view.webview.options).toEqual({ enableScripts: true, localResourceRoots: ["ext/media"] });
  });

  it("passes messages and the dispose on, and reports visibility only when shown", () => {
    const { view, fire } = fakeView();
    const h = hooks();
    mountSidebarWebview(view as unknown as vscode.WebviewView, ctx, h);
    fire.message!({ type: "ready" });
    expect(h.onMessage).toHaveBeenCalledWith({ type: "ready" });
    view.visible = false;
    fire.visibility!();
    expect(h.onVisible).not.toHaveBeenCalled();
    view.visible = true;
    fire.visibility!();
    expect(h.onVisible).toHaveBeenCalledTimes(1);
    fire.dispose!();
    expect(h.onDispose).toHaveBeenCalledTimes(1);
  });
});
