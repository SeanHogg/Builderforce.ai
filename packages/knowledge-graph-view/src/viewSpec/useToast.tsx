/** The world's one toast (mockup `#toast`): short status text, gone after a few seconds. Children say things through the context, not a prop. */
import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

const TOAST_MS = 3200;

export interface ToastApi { say(text: string): void }

export const ToastContext = createContext<ToastApi>({ say: () => {} });

export function useToast(): { api: ToastApi; node: ReactNode } {
    const [text, setText] = useState<{ text: string; n: number } | null>(null);
    const say = useCallback((next: string) => setText(current => ({ text: next, n: (current?.n ?? 0) + 1 })), []);
    useEffect(() => {
        if (!text) return undefined;
        const timer = setTimeout(() => setText(null), TOAST_MS);
        return () => clearTimeout(timer);
    }, [text]);
    const api = useMemo(() => ({ say }), [say]);
    return { api, node: <p className="aw-toast" aria-live="polite" aria-atomic="true" data-testid="agent-world-toast" data-shown={text ? '' : undefined}>{text?.text ?? ''}</p> };
}
