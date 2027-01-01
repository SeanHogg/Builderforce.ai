import * as vscode from "vscode";
import { editorFrameOf, sameFrame } from "../knowledge/knowledgeEditorFrame";
import type { KnowledgeEditorFrame } from "../knowledge/knowledgeProtocol";
import type { KnowledgeRoot } from "../knowledge/knowledgeRoots";

/** At most one post per this window (ms): the LAST editor state in it, posted when it ends. */
export const EDITOR_FEED_MS = 100;

/** Tells the World which lines the text editor shows, so its code band follows. While the panel is hidden it listens to nothing. */
export class KnowledgeEditorFeed implements vscode.Disposable {
  /** The editor listeners while the panel is visible (empty when hidden). */
  private listeners: vscode.Disposable[] = [];
  /** The trailing post pending in the current {@link EDITOR_FEED_MS} window. */
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The text editor last scrolled, selected in or focused: the panel itself taking focus leaves no active text editor. */
  private seen: vscode.TextEditor | undefined;
  private last: KnowledgeEditorFrame | null = null;

  constructor(
    private readonly root: () => KnowledgeRoot | undefined,
    private readonly post: (frame: KnowledgeEditorFrame) => void,
  ) {}

  follow(visible: boolean): void {
    if (!visible) { this.dispose(); return; }
    if (this.listeners.length > 0) return;
    const seen = (editor: vscode.TextEditor | undefined): void => {
      if (editor) this.seen = editor;
      this.timer ??= setTimeout(() => { this.timer = undefined; this.send(); }, EDITOR_FEED_MS);
    };
    this.listeners = [
      vscode.window.onDidChangeTextEditorVisibleRanges((e) => seen(e.textEditor)),
      vscode.window.onDidChangeTextEditorSelection((e) => seen(e.textEditor)),
      vscode.window.onDidChangeActiveTextEditor((editor) => seen(editor)),
    ];
    // Shown again: say where the editor is now, the view may have missed every change while hidden.
    this.last = null;
    seen(vscode.window.activeTextEditor ?? vscode.window.visibleTextEditors[0]);
  }

  dispose(): void {
    for (const listener of this.listeners) listener.dispose();
    this.listeners = [];
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Posts the last-seen editor's view when it shows a file of the loaded root and differs from the last post. */
  private send(): void {
    const frame = editorFrameOf(this.seen, this.root());
    if (!frame || sameFrame(frame, this.last)) return;
    this.last = frame;
    this.post(frame);
  }
}
