import { openLocalDraft } from '@/lib/localDrafts';
import type { InitData } from '../bridge/vscodeBridge';

/** The host's frame with its signed-out draft under the id this device keeps it, which a workspace can take. */
export function panelInit(init: InitData): InitData {
  const { session } = init;
  return session?.durable === false ? { ...init, session: { ...session, id: openLocalDraft(session.id) } } : init;
}
