/**
 * What `/manifest init|move`, `/loc` and `/scan` say on the WEB, worded from the `composerCommands` catalog (the web
 * counterpart of the editor's `labels.ts` / `locLabels.ts` / `scanLabels.ts`). Pure over a translate function, so it is
 * unit-tested without React; `useWebWorkspaceCommandText` binds it to next-intl.
 *
 * Each executor takes the narrow slice of the shared copy contract it words (`ManifestInitText`, `LocText`, `ScanText`),
 * so no host has to word what it does not run.
 */
import type { DetectionNote } from '@builderforce/app-detect';
import { detectionNoteArgs, MANIFEST_PATH, type LocText, type ManifestInitText, type ManifestMoveText, type ScanText } from '@builderforce/composer-commands';
import { webComposerCommandText, type ComposerTranslate } from './webComposerCommandText';

/** `/manifest init` and `/manifest move`. */
export type WebManifestText = ManifestInitText & ManifestMoveText;

/** `/scan` and `/scan-fix`: the shared sentences, plus the two the web alone says. */
export interface WebScanText extends ScanText {
  /** Another scan of this app is still running. */
  busy: string;
  /** The Visualizer review (findings, line coverage, test cases) runs in the desktop app only. */
  visualizerDesktop: string;
}

const list = (items: readonly string[]): string => items.join(', ');

/**
 * One detection note in the person's language: the catalog key `notes.<code>`, its `{0}`, `{1}`… placeholders filled by the
 * shared code → arguments mapping (`detectionNoteArgs`), prefixed by the file the note is about when it has one.
 */
export function detectionNoteText(t: ComposerTranslate, note: DetectionNote): string {
  const body = t(`notes.${note.code}`, Object.fromEntries(detectionNoteArgs(note).map((arg, index) => [String(index), arg])));
  return note.source ? t('notes.withSource', { source: note.source, body }) : body;
}

export function webManifestText(t: ComposerTranslate): WebManifestText {
  const base = webComposerCommandText(t);
  const path = MANIFEST_PATH;
  return {
    pickFolder: base.pickFolder,
    noFolderChosen: base.noFolderChosen,
    writeRefused: base.writeRefused,
    services: base.services,
    resources: base.resources,
    launchHint: base.launchHint,
    noteLines: (notes) => (notes.length > 0 ? [t('manifest.notes'), ...notes.map((note) => detectionNoteText(t, note))] : []),
    manifestPreviewTitle: t('manifest.previewTitle'),
    manifestDiffTitle: t('manifest.diffTitle'),
    manifestWriteQuestion: t('manifest.writeQuestion', { path }),
    manifestWrite: t('manifest.write'),
    manifestReplaceQuestion: t('manifest.replaceQuestion', { path }),
    manifestReplace: t('manifest.replace'),
    manifestDeclined: t('manifest.declined'),
    manifestWritten: (services, resources) => t('manifest.written', { path, services, resources }),
    manifestInitMoveFirst: (file, canonical) => t('manifest.initMoveFirst', { file, canonical }),
    manifestMoveAction: t('manifest.moveAction'),
    manifestMoveNone: (folder, files) => t('manifest.moveNone', { folder, files: list(files) }),
    manifestMoveExists: (file, canonical) => t('manifest.moveExists', { file, canonical }),
    manifestMoveQuestion: (file, canonical, folder) => t('manifest.moveQuestion', { file, canonical, folder }),
    manifestMove: t('manifest.move'),
    manifestMoveDeclined: t('manifest.moveDeclined'),
    manifestMoved: (file, canonical) => t('manifest.moved', { file, canonical }),
    manifestSchemaDropNote: (url) => t('manifest.schemaDropNote', { url }),
    manifestSchemaRemoveQuestion: (file, url, folder) => t('manifest.schemaRemoveQuestion', { file, url, folder }),
    manifestSchemaRemove: t('manifest.schemaRemove'),
    manifestSchemaKept: t('manifest.schemaKept'),
    manifestSchemaChanged: (file) => t('manifest.schemaChanged', { file }),
    manifestSchemaRemoved: (file) => t('manifest.schemaRemoved', { file }),
  };
}

export function webLocText(t: ComposerTranslate): LocText {
  const base = webComposerCommandText(t);
  return {
    pickFolder: base.pickFolder,
    noFolderChosen: base.noFolderChosen,
    locDescription: base.describe('loc'),
    locFailed: (error) => t('loc.failed', { error }),
    locTotals: (code, tests, godFiles, files) => t('loc.totals', { code, tests, godFiles, files }),
    locTruncated: (files) => t('loc.truncated', { files }),
    locSkipped: (count) => t('loc.skipped', { count }),
    locLargest: t('loc.largest'),
    locByFolder: t('loc.byFolder'),
    locBaseline: (measuredAt, commit) => t('loc.baseline', { measuredAt, commit }),
    locDelta: (code, percent, tests, godFiles) => t('loc.delta', { code, percent, tests, godFiles }),
  };
}

export function webScanText(t: ComposerTranslate): WebScanText {
  return {
    eslintMissing: (where) => t('scan.eslintMissing', { where }),
    eslintTimeout: (where, seconds) => t('scan.eslintTimeout', { where, seconds }),
    eslintFailed: (where, detail) => t('scan.eslintFailed', { where, detail }),
    eslintJson: (where) => t('scan.eslintJson', { where }),
    eslintCleared: (count) => t('scan.eslintCleared', { count }),
    eslintFindings: (count, shown) => t('scan.eslintFindings', { count, shown }),
    fixAvailable: (detail) => t('scan.fixAvailable', { detail }),
    saveFirst: t('scan.saveFirst'),
    fixAction: t('scan.fixAction'),
    unavailable: (what) => t('scan.unavailable', { what }),
    coverageBranches: (name, covered, total) => t('scan.coverageBranches', { name, covered, total }),
    coverageNone: t('scan.coverageNone'),
    stopped: t('scan.stopped'),
    busy: t('scan.busy'),
    visualizerDesktop: t('scan.visualizerDesktop'),
  };
}
