import '@xterm/xterm/css/xterm.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { observeResizeOnAnimationFrame } from '../lib/observeResize';
import { copyTextToClipboard } from '../lib/useCopyToClipboard';
import { isMacPlatform, readTerminalBuffer, terminalKeyAction, type NavigatorPlatformLike } from './terminalClipboard';

interface TerminalProps {
  /** The terminal is ready to write to; what it returns (a detach) runs when the terminal is disposed. */
  onReady?: (write: (data: string) => void) => void | (() => void);
  onInput?: (data: string) => void;
  /**
   * Receives a reader for the whole buffer (scrollback included) as plain text, once the
   * terminal has loaded — the panel's Copy action. Reads `''` after the terminal is disposed.
   */
  onBufferReader?: (read: () => string) => void;
}

export function Terminal({ onReady, onInput, onBufferReader }: TerminalProps) {
  const t = useTranslations('ide');
  const containerRef = useRef<HTMLDivElement>(null);
  // Read through a ref so the mount effect (which must run once) never has to
  // list the translator as a dependency and re-create the xterm instance.
  const tRef = useRef(t);
  tRef.current = t;
  const terminalRef = useRef<import('@xterm/xterm').Terminal | null>(null);

  useEffect(() => {
    if (!containerRef.current || typeof window === 'undefined') return;

    let term: import('@xterm/xterm').Terminal | undefined;

    const init = async () => {
      const [{ Terminal: XTerm }, { FitAddon }, { WebLinksAddon }] = await Promise.all([
        import('@xterm/xterm'),
        import('@xterm/addon-fit'),
        import('@xterm/addon-web-links'),
      ]);

      // xterm CSS is loaded via a script tag or global stylesheet at runtime

      term = new XTerm({
        // xterm renders to its OWN canvas from this plain JS object — it never
        // reads our stylesheet, so a `var()` here resolves to nothing and the
        // cursor disappears (which is what a token sweep had left it as). The
        // terminal is deliberately dark in both themes, as terminals are.
        theme: {
          background: '#1a1a2e',
          foreground: '#e0e0e0',
          cursor: '#ffffff',
        },
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
        cursorBlink: true,
        convertEol: true,
      });

      const fitAddon = new FitAddon();
      const webLinksAddon = new WebLinksAddon();
      term.loadAddon(fitAddon);
      term.loadAddon(webLinksAddon);

      let fitCleanup: (() => void) | undefined;
      if (containerRef.current) {
        term.open(containerRef.current);
        fitAddon.fit();
        // Re-fit after layout so we get correct width (avoids squished text when container width was 0 on first paint)
        const raf = requestAnimationFrame(() => {
          requestAnimationFrame(() => fitAddon.fit());
        });
        const t = setTimeout(() => fitAddon.fit(), 100);
        fitCleanup = () => {
          cancelAnimationFrame(raf);
          clearTimeout(t);
        };
      }

      terminalRef.current = term;

      term.writeln(`\x1b[32m${tRef.current('runLog.terminalBanner')}\x1b[0m`);
      term.writeln(tRef.current('runLog.terminalReady'));
      term.write('\r\n$ ');

      term.onData((data) => {
        term!.write(data);
        onInput?.(data);
      });

      // Windows/Linux: Ctrl+C copies a selection (the interrupt only without one), Ctrl+Shift+C
      // copies, Ctrl+V pastes. macOS: Cmd+C / Cmd+V, and Ctrl+C is always the interrupt. Paste
      // goes through the browser's paste event. Returning false keeps xterm from also sending
      // the key (or, for a swallowed keypress/keyup, its letter) to the shell.
      const isMac = isMacPlatform(navigator as NavigatorPlatformLike);
      term.attachCustomKeyEventHandler((event) => {
        const action = terminalKeyAction(event, { hasSelection: term!.hasSelection(), isMac });
        if (action === 'pass') return true;
        if (action === 'copy') {
          event.preventDefault();
          const selection = term!.getSelection();
          if (selection) void copyTextToClipboard(selection);
          term!.clearSelection();
        }
        return false;
      });

      let readable = true;
      onBufferReader?.(() => (readable && term ? readTerminalBuffer(term.buffer.active) : ''));

      const detach = onReady?.((data: string) => {
        term!.write(data);
      });

      const disconnectResize = containerRef.current
        ? observeResizeOnAnimationFrame(containerRef.current, () => fitAddon.fit())
        : () => undefined;

      let resizeTimer: ReturnType<typeof setTimeout> | null = null;
      const onWindowResize = () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          resizeTimer = null;
          fitAddon.fit();
        }, 50);
      };
      window.addEventListener('resize', onWindowResize);

      return () => {
        readable = false;
        disconnectResize();
        window.removeEventListener('resize', onWindowResize);
        if (resizeTimer) clearTimeout(resizeTimer);
        fitCleanup?.();
        if (typeof detach === 'function') detach();
      };
    };

    let cleanupFn: (() => void) | undefined;
    let disposed = false;
    // Unmounted before xterm loaded: the late cleanup (and the writer's detach) runs as soon as it exists.
    init().then(fn => { if (disposed) fn(); else cleanupFn = fn; });

    return () => {
      disposed = true;
      cleanupFn?.();
      term?.dispose();
      terminalRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="shell-container h-full" style={{ minWidth: 0 }}>
      <div ref={containerRef} style={{ width: '100%', minWidth: 0, height: '100%' }} />
    </div>
  );
}
