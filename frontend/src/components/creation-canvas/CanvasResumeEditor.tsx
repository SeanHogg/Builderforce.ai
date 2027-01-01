import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CreationNodeData } from './types';
import { DocumentEditor } from './DocumentEditor';
import { ResumeStructuredEditor } from './ResumeStructuredEditor';
import styles from './styles/documents.module.css';
import {
  RESUME_TEMPLATES,
  activeResumeRevision,
  deleteResumeRevision,
  detachResumeRevision,
  deriveResume,
  originalResumeRevision,
  promoteResumeToMaster,
  restoreResumeAsNew,
  resumeFamilyFromNode,
  resumeNodePatch,
  selectResumeRevision,
  updateActiveResume,
  updateActiveResumePresentation,
  updateResumeFamilySettings,
  type CanvasResumeFamily,
  type ResumeTemplateId,
  type ResumeOrientation,
  type ResumePageSize,
} from '@/lib/canvasResume';
import { renderCanvasResumeRevision, resumePageDimensions } from '@/lib/canvasResumeRenderer';
import { mergeResumeAsNewVersion, type ResumeDiffSection } from '@/lib/canvasResumeDiff';
import { IconBar } from '@builderforce/design-system/react';
import { ResumeCompareView } from './ResumeCompareView';
import { ResumeImportReview } from './ResumeImportReview';
import { ResumeDocumentStyles, ResumePreview } from './ResumePreview';
import { ResumeSharePanel, type ResumeShareActions } from './ResumeSharePanel';
import { ResumeToolsSection } from './ResumeToolsSection';
import { useResumeImport } from './useResumeImport';
import { useResumeTools } from './useResumeTools';

const SECTIONS = [{ id: 'document', icon: 'document' }, { id: 'details', icon: 'info' }, { id: 'tools', icon: 'sparkles' }] as const;
type ResumeSection = (typeof SECTIONS)[number]['id'];
const VIEWS = [{ id: 'edit', icon: 'edit' }, { id: 'preview', icon: 'eye' }, { id: 'compare', icon: 'diff' }] as const;
type ResumeView = (typeof VIEWS)[number]['id'];
const PAGE_MODES = [{ id: 'continuous', icon: 'page-surface' }, { id: 'paged', icon: 'sheets' }, { id: 'spread', icon: 'knowledge' }] as const;
type PendingLifecycleAction = { kind: 'promote' | 'delete'; revisionId: string } | null;

/**
 * `variant` is the one thing that differs between the three places this mounts:
 *   - 'full'      the full-screen page (`CanvasPageSurface`) — the document plus every
 *                 control, grouped into Document / Details / Tools tabs.
 *   - 'card'      the board card (`CreationNode`) — the rendered document ONLY. Every
 *                 control moved out to the inspector below; a card that still drew them
 *                 was the board's résumé, its controls, AND the Brain dock competing for
 *                 the same width, with the document itself the smallest of the three.
 *   - 'inspector' the anchored inspector's résumé section (`ResumeInspectorSection`) —
 *                 Details and Tools, no Document tab: the card behind this panel is
 *                 already showing the document, so a second copy of it in here would be
 *                 the same drift `brainDockPreferences.ts` retired the floating Brain
 *                 card to avoid — two live views of the same thing, open at once.
 */
export function CanvasResumeEditor({ data, onEdit, onTailor, onDetach, shareActions, variant = 'full' }: { data: CreationNodeData; onEdit?: (patch: Partial<CreationNodeData>) => void; onTailor?: (prompt: string) => void; onDetach?: (data: Partial<CreationNodeData>) => void; shareActions?: ResumeShareActions; variant?: 'full' | 'card' | 'inspector' }) {
  const t = useTranslations('creationCanvas.resumeEditor');
  /**
   * EVERY DERIVATION BELOW IS MEMOISED, AND THAT IS LOAD-BEARING — here, in
   * `useResumeTools` and in `ResumeCompareView`.
   *
   * Rendering a résumé is not cheap — deep-clone the document, project it to Markdown,
   * convert to HTML, split it into sections and re-order them per template — and this
   * component used to do it twice per React render, plus once per template thumbnail,
   * plus a full ATS analysis, a structural diff and a duplicate-bullet scan. None of
   * that depends on the state that actually changes: typing one character into the job
   * description, or nudging the zoom slider, re-rendered both documents and all twelve
   * gallery thumbnails. On a board holding several résumé cards that is the difference
   * between a slider that drags and one that stutters.
   *
   * `family` is memoised first because everything else keys off its identity — it is
   * rebuilt by a validating parse, so recomputing it per render made every downstream
   * memo (and the Escape-key effect below) miss on every render regardless.
   */
  const family = useMemo(() => resumeFamilyFromNode(data), [data.resumeFamily]);
  const input = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<ResumeView>('preview');
  // The header used to be every control at once — version, privacy, template, page
  // metadata, THEN the three AI accordions — stacked above the rendered document, so
  // opening a résumé full-size showed everything except the résumé. Grouped into tabs,
  // the default is the document itself; picking a view mode below jumps back to it so
  // "Edit" or "Compare" is never a click that changes state you cannot see.
  const [section, setSection] = useState<ResumeSection>(variant === 'inspector' ? 'details' : 'document');
  const [newTitle, setNewTitle] = useState('');
  const [mergeSections, setMergeSections] = useState<ResumeDiffSection[]>([]);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [sharesOpen, setSharesOpen] = useState(false);
  const [pendingLifecycleAction, setPendingLifecycleAction] = useState<PendingLifecycleAction>(null);
  const resumeImport = useResumeImport({ family, onEdit, onImported: () => setView('preview') });

  useEffect(() => {
    if (view !== 'preview') return;
    const closePreview = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const current = family ? activeResumeRevision(family) : null;
      setView(current?.kind === 'derived' ? 'edit' : 'compare');
    };
    window.addEventListener('keydown', closePreview);
    return () => window.removeEventListener('keydown', closePreview);
  }, [family, view]);

  const active = useMemo(() => family ? activeResumeRevision(family) : null, [family]);
  const original = useMemo(() => family ? originalResumeRevision(family) : null, [family]);
  const rendered = useMemo(() => active ? renderCanvasResumeRevision(active) : null, [active]);
  const tools = useResumeTools(active);
  // Twelve full résumé renders. Gated on `galleryOpen` as well as memoised, so a closed
  // gallery costs nothing at all rather than costing twelve renders nobody can see.
  // `inner` is kept whole: React writes the HTML again for a new object, and a thumbnail replaced mid-press loses the click.
  const thumbnails = useMemo(() => galleryOpen && active
    ? RESUME_TEMPLATES.map((item) => ({ item, inner: { __html: renderCanvasResumeRevision({ ...active, templateId: item.id }).html } }))
    : [], [active, galleryOpen]);

  const commit = (next: CanvasResumeFamily) => onEdit?.({
    ...resumeNodePatch(next),
    status: activeResumeRevision(next).kind === 'original' ? t('statusOriginal') : t('statusDerived'),
  });
  const filePicker = <input ref={input} type="file" hidden accept=".pdf,.doc,.docx,.rtf,.txt,.md,.markdown,.json,.png,.jpg,.jpeg,.webp" onChange={resumeImport.choose} />;

  if (!family || !active || !original || !rendered) return <div className={`${styles.resumeEmpty} nodrag nowheel`} onPointerDownCapture={(event) => event.stopPropagation()}>
    <strong>{t('emptyTitle')}</strong>
    <p>{t('emptyBody')}</p>
    {filePicker}
    <button type="button" disabled={!onEdit} onClick={() => input.current?.click()}>{t('upload')}</button>
    <small>{t('acceptedFormats')}</small>
    <ResumeImportReview resumeImport={resumeImport} />
  </div>;

  const page = resumePageDimensions(active.pageSize, active.orientation);

  // The card shows the document and nothing else — no header, no tabs. Version, privacy,
  // template and the AI tools are in the inspector (`ResumeInspectorSection`).
  if (variant === 'card') return <div className={`${styles.resumeStudio} nodrag nowheel`}>
    <ResumeDocumentStyles />
    <ResumePreview html={rendered.html} page={page} zoom={family.viewZoom} mode={family.previewMode} closable={false} onClose={() => {}} />
  </div>;

  const changePresentation = (patch: Parameters<typeof updateActiveResumePresentation>[1]) => commit(updateActiveResumePresentation(family, patch));
  const createVersion = () => {
    const next = deriveResume(family, newTitle || t('untitledVersion'), { fromRevisionId: family.originalRevisionId });
    setNewTitle('');
    setView('edit');
    commit(next);
  };
  const mergeFromOriginal = () => {
    const merged = mergeResumeAsNewVersion(family, original, active, new Set(mergeSections), t('mergedVersion', { title: active.title }));
    setMergeSections([]);
    setView('edit');
    commit(merged);
  };
  const detachVersion = () => {
    const detached = detachResumeRevision(family, active.id);
    if (detached) onDetach?.({ title: active.title, ...resumeNodePatch(detached), status: t('statusOriginal') });
  };
  const isDefaultTemplate = family.defaultTemplateId === active.templateId;

  return <div className={`${styles.resumeStudio} nodrag nowheel`} onPointerDownCapture={(event) => event.stopPropagation()}>
    <ResumeDocumentStyles />
    {filePicker}
    <IconBar className={styles.resumeSectionTabs} label={t('resumeSections')} value={section}
      items={SECTIONS.filter((tab) => tab.id !== 'document' || variant !== 'inspector').map((tab) => ({ ...tab, label: t(`section_${tab.id}`), run: () => setSection(tab.id) }))} />
    {section === 'details' && <div className={styles.resumeSectionBody}>
    <div className={styles.resumeSourceBar}>
      <label><span>{t('version')}</span><select value={active.id} onChange={(event) => commit(selectResumeRevision(family, event.target.value))}>
        {family.revisions.map((revision) => <option key={revision.id} value={revision.id}>{revision.kind === 'original' ? t('originalPrefix', { title: revision.title }) : revision.title}{revision.id === family.masterRevisionId ? ` · ${t('master')}` : ''}</option>)}
      </select></label>
      <span className={styles.resumeImmutable} data-original={active.kind === 'original' || undefined}>{active.kind === 'original' ? t('immutableOriginal') : t('editableVersion')}</span>
      <label><span>{t('privacy')}</span><select value={family.privacy} disabled={!onEdit} onChange={(event) => commit(updateResumeFamilySettings(family, { privacy: event.target.value as CanvasResumeFamily['privacy'] }))}>
        {(['private', 'recruiter_only', 'connections', 'public', 'draft'] as const).map((privacy) => <option key={privacy} value={privacy}>{t(`privacy_${privacy}`)}</option>)}
      </select></label>
      <IconBar mode="actions" label={t('sourceActions')} value={sharesOpen ? 'share' : null} items={[
        { id: 'makeMaster', label: t('makeMaster'), icon: 'flag', disabled: !onEdit || active.id === family.masterRevisionId, run: () => setPendingLifecycleAction({ kind: 'promote', revisionId: active.id }) },
        { id: 'archive', label: family.archivedAt ? t('unarchive') : t('archive'), icon: 'archive', disabled: !onEdit, run: () => commit(updateResumeFamilySettings(family, { archivedAt: family.archivedAt ? null : new Date().toISOString() })) },
        { id: 'watch', label: family.watched ? t('unwatch') : t('watch'), icon: 'eye', pressed: family.watched, disabled: !onEdit, run: () => commit(updateResumeFamilySettings(family, { watched: !family.watched })) },
        { id: 'share', label: t('shareResume'), icon: 'share-canvas', expands: true, disabled: !shareActions || family.privacy !== 'public', run: () => setSharesOpen((open) => !open) },
      ]} />
    </div>
    <ResumeImportReview resumeImport={resumeImport} />
    {sharesOpen && shareActions && <ResumeSharePanel key={family.originalRevisionId} actions={shareActions} />}
    <div className={styles.resumeVersionCreator}>
      <input value={newTitle} placeholder={t('versionNamePlaceholder')} aria-label={t('versionName')} onChange={(event) => setNewTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') createVersion(); }} />
      <IconBar mode="actions" label={t('versionActions')} value={null} items={[
        { id: 'create', label: t('createFromOriginal'), icon: 'plus', disabled: !onEdit, run: createVersion },
        { id: 'import', label: t('importAsVersion'), icon: 'attachment', disabled: !onEdit, run: () => input.current?.click() },
        ...(active.kind === 'derived' ? [
          { id: 'restore', label: t('restoreAsNew'), icon: 'refresh', disabled: !onEdit, run: () => commit(restoreResumeAsNew(family, active.id, t('restoredVersion', { title: active.title }))) },
          { id: 'delete', label: t('deleteVersion'), icon: 'trash', tone: 'danger' as const, disabled: !onEdit || active.id === family.masterRevisionId, run: () => setPendingLifecycleAction({ kind: 'delete', revisionId: active.id }) },
          { id: 'detach', label: t('detachVersion'), icon: 'branch', disabled: !onDetach, run: detachVersion },
        ] : []),
      ]} />
      {active.kind === 'derived' && <label className={styles.resumeRename}><span>{t('renameVersion')}</span><input key={active.id} defaultValue={active.title} disabled={!onEdit} onBlur={(event) => {
        const title = event.currentTarget.value.trim();
        if (title && title !== active.title) commit(updateActiveResume(family, { title }));
      }} /></label>}
    </div>
    {pendingLifecycleAction && (() => {
      const revision = family.revisions.find((item) => item.id === pendingLifecycleAction.revisionId);
      if (!revision) return null;
      const descendantCount = family.revisions.filter((item) => item.sourceRevisionId === revision.id).length;
      const promote = pendingLifecycleAction.kind === 'promote';
      return <section className={styles.resumeLifecycleDialog} role="dialog" aria-modal="true" aria-labelledby="resume-lifecycle-title">
        <strong id="resume-lifecycle-title">{promote ? t('confirmMasterTitle') : t('confirmDeleteTitle')}</strong>
        <p>{promote
          ? t('confirmMasterBody', { title: revision.title })
          : t('confirmDeleteBody', { title: revision.title, count: descendantCount })}</p>
        <div>
          <button type="button" autoFocus onClick={() => setPendingLifecycleAction(null)}>{t('cancelLifecycleAction')}</button>
          <button type="button" onClick={() => {
            commit(promote ? promoteResumeToMaster(family, revision.id) : deleteResumeRevision(family, revision.id));
            setPendingLifecycleAction(null);
          }}>{promote ? t('confirmMakeMaster') : t('confirmDeleteVersion')}</button>
        </div>
      </section>;
    })()}
    <div className={styles.resumeControls}>
      {/* `manual`: on the full page, picking a view leaves this section, so an arrow key must only move focus. */}
      <IconBar manual label={t('viewMode')} value={view} items={VIEWS.map((mode) => ({
        ...mode, label: t(mode.id), disabled: mode.id === 'edit' && active.kind === 'original',
        run: () => { setView(mode.id); setSection(variant === 'inspector' ? 'details' : 'document'); },
      }))} />
      <label><span>{t('template')}</span><select value={active.templateId} disabled={!onEdit} onChange={(event) => changePresentation({ templateId: event.target.value as ResumeTemplateId })}>
        {RESUME_TEMPLATES.map((item) => <option key={item.id} value={item.id}>{t(item.labelKey)}</option>)}
      </select></label>
      <IconBar mode="actions" label={t('templateActions')} value={galleryOpen ? 'browse' : null} items={[
        { id: 'browse', label: t('browseTemplates'), icon: 'template', expands: true, run: () => setGalleryOpen((open) => !open) },
        { id: 'default', label: isDefaultTemplate ? t('defaultTemplate') : t('setDefaultTemplate'), icon: 'pin', shown: isDefaultTemplate, disabled: !onEdit || isDefaultTemplate, run: () => commit(updateResumeFamilySettings(family, { defaultTemplateId: active.templateId })) },
      ]} />
      <label><span>{t('pageSize')}</span><select value={active.pageSize} disabled={!onEdit} onChange={(event) => changePresentation({ pageSize: event.target.value as ResumePageSize })}>
        {(['letter', 'legal', 'a4'] as const).map((size) => <option key={size} value={size}>{t(`pageSize_${size}`)}</option>)}
      </select></label>
      <label><span>{t('orientation')}</span><select value={active.orientation} disabled={!onEdit} onChange={(event) => changePresentation({ orientation: event.target.value as ResumeOrientation })}>
        {(['portrait', 'landscape'] as const).map((orientation) => <option key={orientation} value={orientation}>{t(`orientation_${orientation}`)}</option>)}
      </select></label>
      <label><span>{t('zoom', { zoom: family.viewZoom })}</span><input aria-label={t('zoomControl')} type="range" min="40" max="125" step="5" value={family.viewZoom} disabled={!onEdit} onChange={(event) => commit(updateResumeFamilySettings(family, { viewZoom: Number(event.target.value) }))} /></label>
      <IconBar mode="toggle" label={t('pageViewMode')} value={family.previewMode}
        items={PAGE_MODES.map((mode) => ({ ...mode, label: t(`pageView_${mode.id}`), disabled: !onEdit, run: () => commit(updateResumeFamilySettings(family, { previewMode: mode.id })) }))} />
    </div>
    {galleryOpen && <section className={styles.resumeTemplateGallery} aria-label={t('templateGallery')}>
      {thumbnails.map(({ item, inner }) => {
        const selected = active.templateId === item.id;
        return <button key={item.id} type="button" aria-pressed={selected} disabled={!onEdit} onClick={() => changePresentation({ templateId: item.id })}>
          <span className={styles.resumeTemplateThumbnail}><span dangerouslySetInnerHTML={inner} /></span>
          <strong>{t(item.labelKey)}</strong><small>{item.industry} · {item.columns === 2 ? t('twoColumns') : t('oneColumn')}</small>
          <em>{item.firstParty ? t('firstPartyTemplate') : item.creator}</em>
          {family.defaultTemplateId === item.id && <i>{t('defaultTemplate')}</i>}
        </button>;
      })}
    </section>}
    </div>}
    {section === 'tools' && <ResumeToolsSection active={active} tools={tools} editable={!!onEdit} onTailor={onTailor} onConsolidate={(document) => commit(updateActiveResume(family, { document }))} />}
    {/* In 'inspector' there is no Document tab — the card behind this panel already IS
        the document. Edit and Compare still need somewhere to live (they change or
        compare the underlying content, which nothing else here does), so they render
        under Details instead; Preview does not, since re-showing the same render the
        card is already showing would be the redundant second copy this split exists
        to avoid. */}
    {(section === 'document' || (variant === 'inspector' && section === 'details' && view !== 'preview')) && <div className={styles.resumeSectionBody}>
    {view === 'edit' && active.kind === 'derived' && <div className={styles.resumeEditStack}>
      {active.document && <ResumeStructuredEditor document={active.document} onChange={(document) => commit(updateActiveResume(family, { document }))} />}
      <details className={styles.resumeRawEditor} open={!active.document}><summary>{t('rawTextEditor')}</summary><DocumentEditor markdown={active.markdown} label={t('editorLabel', { title: active.title })} onCommit={(markdown) => commit(updateActiveResume(family, { markdown, structuredStale: !!active.document }))} /></details>
      {active.structuredStale && <p role="status" className={styles.resumeStaleWarning}>{t('structuredStale')}</p>}
    </div>}
    {view === 'preview' && variant !== 'inspector' && <ResumePreview html={rendered.html} page={page} zoom={family.viewZoom} mode={family.previewMode} onClose={() => setView(active.kind === 'derived' ? 'edit' : 'compare')} />}
    {view === 'compare' && <ResumeCompareView original={original} active={active} activeHtml={rendered.html} mergeSections={mergeSections} onMergeSections={setMergeSections} onMerge={onEdit ? mergeFromOriginal : undefined} />}
    </div>}
  </div>;
}
