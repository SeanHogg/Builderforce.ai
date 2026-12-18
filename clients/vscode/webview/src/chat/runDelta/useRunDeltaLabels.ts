/**
 * The run delta card's words in the editor: the web's `runDelta.*` catalog (all five locales),
 * which the chat already has in context — `CanvasScreenProviders` wraps every chat in the
 * `use-intl` provider with the trimmed web catalogs — read through the view's ONE catalog walkers
 * (`runDeltaLabels` for the card and panel, `runDeltaHistoryLabels` for `runDelta.history.*`: the
 * history, the trend and the card's standards line), exactly as the Knowledge view reads `knowledgeGraph.*`.
 *
 * The namespace is a LITERAL on purpose: the catalog trimmer (`collectCanvasNamespaces`, wired for
 * this file in `vite.config.ts`) only ships namespaces it can see as `useTranslations('…')`.
 */

import { useMemo } from 'react';
import { useTranslations } from 'use-intl';
import { runDeltaLabels, type RunDeltaLabels } from '@builderforce/knowledge-graph-view/delta';
import { runDeltaHistoryLabels, type RunDeltaHistoryLabels } from '@builderforce/knowledge-graph-view/delta/history';

/** One key of the `runDelta` catalog, raw; a missing key reads as undefined (the walker's default applies). */
function useRunDeltaRaw(): (key: string) => unknown {
  const t = useTranslations('runDelta');
  return useMemo(() => (key: string) => {
    try {
      return t.raw(key);
    } catch {
      return undefined;
    }
  }, [t]);
}

export function useRunDeltaLabels(): RunDeltaLabels {
  const raw = useRunDeltaRaw();
  return useMemo(() => runDeltaLabels(raw), [raw]);
}

/** The `runDelta.history.*` words: the history and trend under the panel, and the card's standards line. */
export function useRunDeltaHistoryLabels(): RunDeltaHistoryLabels {
  const raw = useRunDeltaRaw();
  return useMemo(() => runDeltaHistoryLabels((key) => raw(`history.${key}`)), [raw]);
}
