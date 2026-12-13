import type { ReactNode } from 'react';
import type { CanvasLens } from '@/lib/canvasLens';
import { CanvasBoardProvider } from '../canvasBoardContext';
import { CanvasHistoryProvider } from '../canvasHistoryContext';
import { CanvasSessionHost } from '../chrome/CanvasSessionHost';

/**
 * THE ONE test provider for anything that reads the board, its history or the session from context — the same providers
 * `CreationCanvas` mounts, with the same state, so a hook under test sees exactly what it sees in the app.
 * Wrap a rendered hook or region in this instead of threading the board's fields in by hand.
 */
export function CanvasTestProviders({ sessionId = 'test-session', persistence = 'local', lens = 'canvas', children }: {
  sessionId?: string;
  persistence?: 'local' | 'server';
  lens?: CanvasLens;
  children: ReactNode;
}) {
  return (
    <CanvasBoardProvider sessionId={sessionId} persistence={persistence}>
      <CanvasHistoryProvider sessionId={sessionId}>
        <CanvasSessionHost sessionId={sessionId} persistence={persistence} lens={lens}>{children}</CanvasSessionHost>
      </CanvasHistoryProvider>
    </CanvasBoardProvider>
  );
}
