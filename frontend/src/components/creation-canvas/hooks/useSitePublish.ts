/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useCallback } from 'react';
import { useLatestRef } from './useLatestRef';
import { primarySessionApp, sessionApps } from '@/lib/canvasSessionApp';

type BoardNode = { id: string; data: { [key: string]: unknown; kind: string } };

export type SitePublishTarget = { kind: 'app' | 'website'; nodeId: string };

/**
 * Which site a Publish press means.
 *
 * An explicit id wins when it names a Builder or Website object. Otherwise the board's primary
 * app (the one with a workspace behind it), then its first Website, then a Builder object that
 * has no workspace yet (publishing it provisions one). Null when the board holds nothing a site
 * could come from.
 */
export function resolveSitePublishTarget(nodes: readonly BoardNode[], siteId?: string): SitePublishTarget | null {
  const named = siteId ? nodes.find((node) => node.id === siteId) : undefined;
  if (named?.data.kind === 'build') return { kind: 'app', nodeId: named.id };
  if (named?.data.kind === 'website') return { kind: 'website', nodeId: named.id };
  const app = primarySessionApp(sessionApps(nodes));
  if (app) return { kind: 'app', nodeId: app.nodeId };
  const website = nodes.find((node) => node.data.kind === 'website');
  if (website) return { kind: 'website', nodeId: website.id };
  const build = nodes.find((node) => node.data.kind === 'build');
  return build ? { kind: 'app', nodeId: build.id } : null;
}

/**
 * THE ONE PUBLISH FLOW for a site. The object panel and the Launch place both come through
 * here, so there is no second publish path to drift from it: an app opens its own Publish
 * panel (`SitePublishPanel`, the one place a site is built and shipped), an authored website
 * publishes through the same delivery bookkeeping, and a board with nothing to publish falls
 * back to the release lifecycle.
 */
export function useSitePublish({ nodes, publishApp, publishWebsite, openReleases }: {
  nodes: readonly BoardNode[];
  publishApp: (buildId?: string) => void;
  publishWebsite: (websiteId?: string) => void;
  openReleases: () => void;
}): (siteId?: string) => void {
  // STABLE: the phase context publishes it to every card's lens, and a function that changed with the board
  // would re-render all of them on every drag frame. The latest board is read when it is PRESSED.
  const latest = useLatestRef({ nodes, publishApp, publishWebsite, openReleases });
  return useCallback((siteId?: string) => {
    const { nodes: board, publishApp: app, publishWebsite: website, openReleases: releases } = latest.current;
    const target = resolveSitePublishTarget(board, siteId);
    if (!target) { releases(); return; }
    if (target.kind === 'website') website(target.nodeId);
    else app(target.nodeId);
  }, [latest]);
}
