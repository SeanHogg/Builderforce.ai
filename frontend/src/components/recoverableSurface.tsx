import { Suspense, useState, type ComponentType } from 'react';
import { raiseNewVersionNotice } from '@/lib/chunkErrorRecovery';
import { ChunkErrorBoundary } from './ChunkErrorBoundary';

interface FailureRule {
  /** Shows nothing instead of a message in its place. */
  quiet: boolean;
  /** A chunk of an older build purges and reloads the page (guarded, see `chunkErrorRecovery`). */
  mayReload: boolean;
}

/**
 * Keeps a chunk that cannot be loaded inside its own surface. `create` returns a new `next/dynamic` component on every
 * call: a rejected import is cached for good by the component that made it, so a retry needs a new one. The `dynamic()`
 * call stays written out at the call site, because Next's compiler reads its literal `import()` and options there.
 */
function recoverableSurface<P extends object>(create: () => ComponentType<P>, { quiet, mayReload }: FailureRule): ComponentType<P> {
  const first = create();
  /** The one to mount next. Shared by every mount, so a surface mounted again later does not meet the old rejection. */
  let current = first;
  /** Raised at most once per surface: mounting it again must not put a dismissed notice back. */
  let noticeRaised = false;
  const giveUp = () => {
    if (noticeRaised) return;
    noticeRaised = true;
    raiseNewVersionNotice();
  };

  return function RecoverableSurface(props: P) {
    const [Surface, setSurface] = useState<ComponentType<P>>(() => current);
    const renew = () => {
      current = create();
      setSurface(() => current);
    };
    const surface = <Surface {...props} />;
    return (
      <ChunkErrorBoundary compact quiet={quiet} onChunkError={renew} onGiveUp={mayReload ? undefined : giveUp}>
        {/* The first one is bare. A Suspense boundary would hydrate after the shell's effects (the policy boot must run
            before them) and may stream server markup out of place. A renewed one must not suspend the page around it. */}
        {Surface === first ? surface : <Suspense fallback={null}>{surface}</Suspense>}
      </ChunkErrorBoundary>
    );
  };
}

/**
 * An extra the page works without: while its chunk cannot be loaded it shows nothing, and it appears by itself once the
 * app can be reached. It never reloads the page: with the app reachable it is tried once more, then the "new version"
 * notice is raised.
 *
 *   const LiveBar = optionalSurface(() => dynamic(() => import('./live/LiveBar').then((m) => m.LiveBar), { ssr: false }));
 */
export function optionalSurface<P extends object>(create: () => ComponentType<P>): ComponentType<P> {
  return recoverableSurface(create, { quiet: true, mayReload: false });
}

/** What the person came for: it says in its own place that it could not be loaded, and a stale build reloads the page. */
export function requiredSurface<P extends object>(create: () => ComponentType<P>): ComponentType<P> {
  return recoverableSurface(create, { quiet: false, mayReload: true });
}

/** Draws nothing, but the app does not work without it (the policy boot): shows nothing, recovers like a required one. */
export function bootSurface<P extends object>(create: () => ComponentType<P>): ComponentType<P> {
  return recoverableSurface(create, { quiet: true, mayReload: true });
}
