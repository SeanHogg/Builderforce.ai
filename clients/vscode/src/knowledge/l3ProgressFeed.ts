/**
 * ONE progress feed per analysis key, so EVERY asker of a shared L3 run sees its progress, not only the asker whose `work`
 * started it. The cache (`createShaCache`) lets a later asker JOIN a run in flight (a review that starts while the indexer's L3
 * pass or a code action is already analysing the same tree); the run's hooks are the first asker's, so a joiner used to get
 * none — its review's `analyse` row sat at 0/1 until the run ended. A joiner is now told the latest progress at once and
 * every one after it.
 *
 * Host-side only (the worker still posts to the one run's `onProgress`); no `vscode`.
 */

import type { WorkspaceExtractedHooks } from "@builderforce/agent-tools/knowledge";

export type FeedProgress = Parameters<NonNullable<WorkspaceExtractedHooks["onProgress"]>>[0];
type Listener = (progress: FeedProgress) => void;

interface Feed {
  listeners: Set<Listener>;
  last?: FeedProgress;
  /** The run that publishes into this feed is in flight. */
  running: boolean;
}

const feeds = new Map<string, Feed>();

/** One asker's hold on a key's feed. */
export interface FeedLease {
  /** A run was already in flight for the key when this asker came (it joins that run). */
  readonly joined: boolean;
  /** The run's progress, to every listener of the key (the run's owner passes this as its `onProgress`). */
  publish(progress: FeedProgress): void;
  /** The run this asker started has begun / ended. */
  runStarted(): void;
  runEnded(): void;
  /** This asker is done listening. */
  leave(): void;
}

/** Joins (creating if need be) the feed of `key`; `listener` is told the latest progress now and each one after. A null key has no one to share with. */
export function leaseFeed(key: string | null, listener?: Listener): FeedLease {
  if (key === null) return { joined: false, publish: (p) => listener?.(p), runStarted() {}, runEnded() {}, leave() {} };
  let feed = feeds.get(key);
  if (!feed) feeds.set(key, (feed = { listeners: new Set(), running: false }));
  const own = feed;
  const joined = own.running;
  const tidy = (): void => { if (!own.running && own.listeners.size === 0 && feeds.get(key) === own) feeds.delete(key); };
  if (listener) {
    own.listeners.add(listener);
    if (own.last) listener(own.last);
  }
  return {
    joined,
    publish: (progress) => { own.last = progress; for (const each of [...own.listeners]) each(progress); },
    runStarted: () => { own.running = true; },
    runEnded: () => { own.running = false; tidy(); },
    leave: () => { if (listener) own.listeners.delete(listener); tidy(); },
  };
}

/** Forget every feed (tests). */
export function forgetProgressFeeds(): void {
  feeds.clear();
}
