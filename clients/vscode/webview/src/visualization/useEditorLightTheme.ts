import { useSyncExternalStore } from 'react';

/**
 * Whether the editor's theme is a light one, LIVE: VS Code marks the webview's `<body>` with `vscode-light` /
 * `vscode-high-contrast-light` (and swaps the class when the person changes theme), so this subscribes to that class instead of
 * reading it once per render.
 */
export function isEditorLightTheme(body: HTMLElement | null = typeof document === 'undefined' ? null : document.body): boolean {
  return !!body && (body.classList.contains('vscode-light') || body.classList.contains('vscode-high-contrast-light'));
}

function subscribe(onChange: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(onChange);
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

export function useEditorLightTheme(): boolean {
  return useSyncExternalStore(subscribe, () => isEditorLightTheme(), () => false);
}
