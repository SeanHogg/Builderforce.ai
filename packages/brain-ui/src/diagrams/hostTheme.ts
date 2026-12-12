import { useEffect, useState } from 'react';

export type HostTheme = 'dark' | 'light';

/**
 * The theme the host is actually painted in — what a library that bakes colours into its output
 * (Mermaid's SVG, a three.js scene) has to match. Read in this order:
 *  1. a VS Code webview's `body` class (`vscode-dark` / `vscode-high-contrast` ⇒ dark,
 *     `vscode-light` / `vscode-high-contrast-light` ⇒ light);
 *  2. the web app's `data-theme` on `<html>`;
 *  3. the OS `prefers-color-scheme`.
 */
export function detectHostTheme(): HostTheme {
  if (typeof document === 'undefined') return 'light';
  const body = document.body?.classList;
  if (body) {
    if (body.contains('vscode-light') || body.contains('vscode-high-contrast-light')) return 'light';
    if (body.contains('vscode-dark') || body.contains('vscode-high-contrast')) return 'dark';
  }
  const declared = document.documentElement.dataset.theme;
  if (declared === 'light') return 'light';
  if (declared === 'dark') return 'dark';
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Re-renders when the host theme changes (body class, `data-theme`, or the OS scheme). */
export function useHostTheme(): HostTheme {
  const [theme, setTheme] = useState<HostTheme>(detectHostTheme);
  useEffect(() => {
    const sync = () => setTheme(detectHostTheme());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    if (document.body) observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined;
    media?.addEventListener?.('change', sync);
    return () => {
      observer.disconnect();
      media?.removeEventListener?.('change', sync);
    };
  }, []);
  return theme;
}

/**
 * A CSS colour expression (`var(--bf-accent, #4f80ff)`) resolved to the `rgb(...)` string the browser
 * computes, for a library that cannot read CSS variables (three.js parses colour strings itself).
 * `host` is an element inside the themed subtree so its custom properties apply.
 */
export function resolveCssColor(host: Element, expression: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const probe = document.createElement('span');
  probe.style.color = fallback;
  probe.style.color = expression;
  probe.style.display = 'none';
  host.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  host.removeChild(probe);
  return resolved && resolved !== '' ? resolved : fallback;
}
