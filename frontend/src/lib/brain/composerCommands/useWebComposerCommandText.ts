// No `'use client'`: this module exports hooks, not a component, so a directive marks no boundary.

import { useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { WebLaunchText } from '@/lib/workspace/workspaceLaunch';
import {
  webComposerChoiceLabels,
  webComposerCommandText,
  webComposerReasons,
  webLaunchText,
  webStarterKitReasons,
  type ComposerTranslate,
  type WebComposerChoiceLabels,
  type WebComposerCommandText,
  type WebComposerReasons,
  type WebStarterKitReasons,
} from './webComposerCommandText';
import { webLocText, webManifestText, webScanText, type WebManifestText, type WebScanText } from './webWorkspaceCommandText';
import type { LocText } from '@builderforce/composer-commands';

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

/** The wording of `/manifest`, `/loc` and `/scan` on the web (`composerCommands.manifest.*`, `.loc.*`, `.scan.*`). */
export function useWebWorkspaceCommandText(): { manifest: WebManifestText; loc: LocText; scan: WebScanText } {
  const t = useComposerTranslate();
  return useMemo(() => ({ manifest: webManifestText(t), loc: webLocText(t), scan: webScanText(t) }), [t]);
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

/** Run declines the preview words (`livePreview.reason.<code>`); any other code is said through its detail. */
const PREVIEW_DECLINES: ReadonlySet<string> = new Set([
  'noBlueprint', 'serviceDeclined', 'databaseDeclined', 'invalidSpec', 'noFiles', 'noContainerPreview', 'blueprintUnavailable',
  'runtimeUnavailable', 'superseded',
]);

/** The web `/launch`'s wording, in the person's language. */
export function useWebLaunchText(): WebLaunchText {
  const t = useComposerTranslate();
  const tWorld = useTranslations('agentWorld');
  const tWorkforce = useTranslations('agentWorkforce');
  const tReason = useTranslations('livePreview.reason');
  return useMemo(() => webLaunchText(t, {
    accept: tWorld('grants.accept'),
    world: tWorld('title'),
    tab: tWorkforce('tab'),
    noModel: tWorkforce('noModel'),
    grantsDeclined: tWorld('grants.declined'),
    previewDecline: (code) => (PREVIEW_DECLINES.has(code) ? tReason(code as never) : undefined),
  }), [t, tWorld, tWorkforce, tReason]);
}
