import { isServableLocalModel } from '@seanhogg/builderforce-local-inference';
import type { PageEngineSet } from './pageEngineSet';

export const BFI_PREWARM_REF = 'local/bfi/bonsai-1.7b-q1_0';

/** Worker control frame. Never attach the user's prompt or start a chat. */
export function bfiPrewarmRequest(model: string, primeGpu: boolean) {
  return { model, bfi_prewarm: true as const, primeGpu };
}

type Active = () => boolean;
type WarmPage = Pick<PageEngineSet, 'probe' | 'prewarm'>;

/** One coordinator per page. Hosts check their local cache and any preferred native
 * engine first. Nothing here downloads, selects a fallback or sends a model request. */
export function createBfiPrewarmer(cachedPage: (active: Active) => Promise<WarmPage | null>) {
  let preparing = false;
  let retryAt = 0;
  async function prepare(active: Active, pinned = false) {
    if (preparing || Date.now() < retryAt || !active()) return;
    preparing = true;
    try {
      const engines = await cachedPage(active);
      if (!active() || !engines?.prewarm) return;
      const candidates = (await engines.probe()).filter(p => p.reachable)
        .flatMap(p => p.models.filter(isServableLocalModel));
      // Without a prompt Auto cannot safely choose between eligible models.
      if (!pinned && candidates.length !== 1) return;
      if (!active() || !candidates.some(model => model.ref === BFI_PREWARM_REF)) return;
      // The worker skips busy or occupied engines. A real turn can reuse the load.
      await engines.prewarm(BFI_PREWARM_REF, undefined, { primeGpu: true });
      retryAt = Date.now() + 60_000;
    } catch {
      // Speculation never surfaces a run error or triggers a gateway fallback.
      retryAt = Date.now() + 10_000;
    } finally {
      preparing = false;
    }
  }

  function focus(target: HTMLElement, allowed: Active, pinned = false) {
    let cancelled = false;
    const active = () => !cancelled && !document.hidden && document.activeElement === target && allowed();
    const timer = window.setTimeout(() => { void prepare(active, pinned); }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }
  return { prepare, focus };
}
