// No `'use client'`: this module exports hooks, not a component, so a directive marks no boundary.

import { useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import {
  webComposerChoiceLabels,
  webComposerCommandText,
  webComposerReasons,
  webStarterKitReasons,
  type ComposerTranslate,
  type WebComposerChoiceLabels,
  type WebComposerCommandText,
  type WebComposerReasons,
  type WebStarterKitReasons,
} from './webComposerCommandText';

/** The `composerCommands` namespace as a key-erased translator; stable while the language is. */
export function useComposerTranslate(): ComposerTranslate {
  const t = useTranslations('composerCommands');
  return useCallback<ComposerTranslate>((key, values) => t(key as never, values as never), [t]);
}

/** The wording of the web's composer commands (`composerCommands.*`), in the person's language. */
export function useWebComposerCommandText(): WebComposerCommandText {
  const t = useComposerTranslate();
  return useMemo(() => webComposerCommandText(t), [t]);
}

/** Why `/starter-kit` cannot run on a page that knows its situation (a viewer, an app with no code workspace). */
export function useWebStarterKitReasons(): WebStarterKitReasons {
  const t = useComposerTranslate();
  return useMemo(() => webStarterKitReasons(t), [t]);
}

/** Why a command is disabled here, and the labels of the choices the disabled ones list. */
export function useWebComposerRegistryCopy(): { reasons: WebComposerReasons; choices: WebComposerChoiceLabels } {
  const t = useComposerTranslate();
  return useMemo(() => ({ reasons: webComposerReasons(t), choices: webComposerChoiceLabels(t) }), [t]);
}
