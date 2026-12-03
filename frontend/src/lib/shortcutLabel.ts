// No `'use client'`: exports a helper and a hook, not a component (the `domainExtras.tsx` rule).

import { useSyncExternalStore } from 'react';

/** What the modifier key is called where the platform is unknown (the server, the first paint). */
const DEFAULT_MOD_LABEL = 'Ctrl';

type PlatformNavigator = { platform?: string; userAgent?: string; userAgentData?: { platform?: string } };

/**
 * The label of the primary modifier key on THIS device: `⌘` on macOS and iOS, `Ctrl` anywhere
 * else. Read lazily from `navigator` (never at import time), so it is safe on the server, where
 * it answers `Ctrl`. Hints only: the handlers themselves accept Ctrl AND Meta.
 */
export function modKeyLabel(nav: PlatformNavigator | undefined = typeof navigator === 'undefined' ? undefined : navigator): string {
  if (!nav) return DEFAULT_MOD_LABEL;
  const platform = nav.userAgentData?.platform || nav.platform || nav.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(platform) ? '⌘' : DEFAULT_MOD_LABEL;
}

/** `Ctrl K` or `⌘ K`: a key chord hint in the device's own modifier. */
export function modShortcutLabel(key: string, modLabel: string = modKeyLabel()): string {
  return `${modLabel} ${key}`;
}

const subscribe = (): (() => void) => () => undefined;

/**
 * The modifier label as a hook: `Ctrl` for the server render and hydration, the device's own
 * label right after (no hydration mismatch: `useSyncExternalStore` swaps it in post-hydration).
 */
export function useModKeyLabel(): string {
  return useSyncExternalStore(subscribe, () => modKeyLabel(), () => DEFAULT_MOD_LABEL);
}
