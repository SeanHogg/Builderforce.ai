import * as vscode from "vscode";
import type { SlideDeck } from "@seanhogg/builderforce-brain-embedded";
import { getWebBaseUrl } from "../gateway/gateway";
import { authed, fetchAuthed } from "./transport";
import { notSignedInError } from "./notSignedIn";

/** The editor has no open Canvas. Use its existing session and binary export transports. */
export async function deliverEditorSlides(secrets: vscode.SecretStorage, deck: SlideDeck): Promise<string> {
  const { title, markdown } = deck;
  const created = await authed<{ session: { id: string } }>(secrets, "/api/creation-sessions", {
    method: "POST", body: JSON.stringify({ title, slidesMarkdown: markdown }),
  });
  if (!created?.session) throw notSignedInError();
  const url = getWebBaseUrl() + "/create/" + encodeURIComponent(created.session.id);
  const link = "[" + title.replace(/[\[\]\\]/g, "") + "](" + url + ")";
  try {
    const response = await fetchAuthed(secrets, "/api/exports/pptx", {
      method: "POST", body: JSON.stringify(deck),
    });
    if (!response?.ok) throw new Error("PPTX " + response?.status);
    const file = await vscode.window.showSaveDialog({ filters: { PowerPoint: ["pptx"] } });
    if (file) await vscode.workspace.fs.writeFile(file, new Uint8Array(await response.arrayBuffer()));
  } catch (error) {
    void vscode.window.showErrorMessage(String(error));
  }
  return link;
}
