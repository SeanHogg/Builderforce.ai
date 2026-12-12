/**
 * The board session this tab has open, readable outside React: what a browser workforce's canvas port
 * (`workforceCanvasPort`) names so an agent's canvas tool falls back to the API when no tab holds the canvas. Published by
 * the shell's `ActiveCanvasProvider`; null when no board is open.
 */
let current: string | null = null;

export function publishActiveBoardSessionId(sessionId: string | null): void {
  current = sessionId;
}

export const activeBoardSessionId = (): string | null => current;
