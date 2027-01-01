/*
 * No `'use client'`: a hook, imported only from inside client boundaries (the web canvas, the VS Code World).
 */
import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { InteriorSource } from '@builderforce/knowledge-graph-view';
import { hasLiveAnatomy, loadAnatomyLive, readCanvasAnatomy, type AnatomyLiveReadings, type CanvasGraph } from '@/lib/objectAnatomy';
import { recordedFailure } from '@/lib/reportError';
import { creationObjectName } from '../creationObjectRegistry';

type Translate = (key: never, values?: never) => string;

/**
 * An anatomy names its words by their full catalog path. Each namespace is asked for by name, and not the root, because that is
 * how a route learns which catalogs to load (`gen-route-namespaces.mjs`).
 */
export function useAnatomyTranslate(): InteriorSource['translate'] {
  const anatomy = useTranslations('objectAnatomy');
  const canvas = useTranslations('creationCanvas');
  const growth = useTranslations('growth');
  const steps = useTranslations('evermindBuild');
  return useMemo(() => {
    const catalogs = { objectAnatomy: anatomy, creationCanvas: canvas, growth, evermindBuild: steps } as unknown as Readonly<Record<string, Translate>>;
    return (key, values) => {
      const dot = key.indexOf('.');
      const translate = catalogs[key.slice(0, dot)];
      return translate ? translate(key.slice(dot + 1) as never, values as never) : key;
    };
  }, [anatomy, canvas, growth, steps]);
}

/** How a host names its board's objects as places in the World. */
export interface InteriorPlaces {
  objectOf(placeId: string): string | null;
  /** Null when the object stands nowhere in the World. */
  placeOf(objectId: string): string | null;
}

export interface InteriorSourceInput {
  graph: CanvasGraph;
  /** Keep it between renders. */
  places: InteriorPlaces;
  projectId: number | null;
  /** Resolves once this host may read account data; a server half waits for it. Null: nobody is signed in, so none is read. Absent: always. Keep it between renders. */
  account?: (() => Promise<void>) | null | undefined;
  editor?: InteriorSource['editor'] | undefined;
  themeClass?: string | undefined;
}

/** A board's objects, as the World goes inside them: the one way both hosts register. */
export function useInteriorSource({ graph, places, projectId, account, editor, themeClass }: InteriorSourceInput): InteriorSource {
  const translate = useAnatomyTranslate();
  const locale = useLocale();
  return useMemo<InteriorSource>(() => {
    const byId = new Map(graph.nodes.map((node) => [node.id, node]));
    const nodeAt = (placeId: string) => byId.get(places.objectOf(placeId) ?? '');
    return {
      can: (placeId) => nodeAt(placeId) !== undefined,
      read: (placeId, live) => {
        const node = nodeAt(placeId);
        const anatomy = node && readCanvasAnatomy(graph, node.id, live as AnatomyLiveReadings | null | undefined);
        return node && anatomy ? { name: creationObjectName(node.data), anatomy } : null;
      },
      load: (placeId) => {
        const node = nodeAt(placeId);
        if (!node || account === null || !hasLiveAnatomy(node)) return null;
        const read = () => loadAnatomyLive(node, { projectId });
        return (account ? account().then(read) : read()).catch((error: unknown) => {
          recordedFailure('Reading the inside of an object', undefined)(error);
          throw error;
        });
      },
      placeOf: (objectId) => (byId.has(objectId) ? places.placeOf(objectId) : null),
      translate, locale,
      ...(editor ? { editor } : {}), ...(themeClass ? { themeClass } : {}),
    };
  }, [graph, places, projectId, account, translate, locale, editor, themeClass]);
}
