/**
 * What a start that threw is, when it is not a fault of the app: a stale tab, a runtime an agent works in, or one another run
 * took. The one test every run-path catch asks, so each is worded by its code (`livePreview.reason.<code>`).
 */
import { RuntimeInUse, RuntimeTaken } from '@/lib/browserRuntime/runtimeErrors';
import type { RunDecline } from './runTarget';
import { staleClientDecline } from './staleClient';

export function startDecline(error: unknown): RunDecline | null {
  if (error instanceof RuntimeInUse) return { code: 'runtimeInUse' };
  if (error instanceof RuntimeTaken) return { code: 'superseded' };
  return staleClientDecline(error);
}
