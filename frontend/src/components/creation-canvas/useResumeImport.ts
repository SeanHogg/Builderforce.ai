import { useState, type ChangeEvent } from 'react';
import { useTranslations } from 'next-intl';
import { importCanvasFile, type ImportTranslator } from '@/domains/canvas/application/ImportCanvasFile';
import { fileTitle } from '@/lib/canvasDocuments';
import {
  activeResumeRevision,
  createResumeFamily,
  deriveResume,
  isJsonResume,
  renderResumeMarkdown,
  resumeDocumentFromJson,
  resumeNodePatch,
  updateActiveResume,
  type CanvasResumeFamily,
} from '@/lib/canvasResume';
import { importResumeSource } from '@/lib/resumeImportApi';
import type { CreationNodeData } from './types';

type ImportStage = 'review' | 'uploading' | 'extracting' | 'ocr' | 'structuring' | 'ready';

export interface ResumeImport {
  /** The file picked and not imported yet. */
  pendingFile: File | null;
  stage: ImportStage;
  /** Why the last import failed, in the reader's language; empty when it did not. */
  error: string;
  choose: (event: ChangeEvent<HTMLInputElement>) => void;
  confirm: () => Promise<void>;
  cancel: () => void;
}

/** A picked `.json` that is already a résumé, in the shape the server extractor returns
 *  — so the caller has one code path whether the document was parsed here or there. */
function localJsonResume(source: string): { document: unknown; sourceFileKey: string | null } | null {
  try {
    const parsed = JSON.parse(source.replace(/^\uFEFF/, '')) as unknown;
    return isJsonResume(parsed) ? { document: parsed, sourceFileKey: null } : null;
  } catch { return null; }
}

/** Picking a résumé file, reading it, and writing it to the object: the first version of a new family, or one more of `family`. */
export function useResumeImport({ family, onEdit, onImported }: { family: CanvasResumeFamily | null; onEdit?: (patch: Partial<CreationNodeData>) => void; onImported: () => void }): ResumeImport {
  const t = useTranslations('creationCanvas.resumeEditor');
  const translateImport = useTranslations('creationCanvas.import') as unknown as ImportTranslator;
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [stage, setStage] = useState<ImportStage>('review');
  const [error, setError] = useState('');

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onEdit) return;
    setPendingFile(file);
    setStage('review');
    setError('');
  };

  const confirm = async () => {
    const file = pendingFile;
    if (!file || !onEdit) return;
    try {
      setStage('uploading');
      let extractedText = '';
      if (!/\.(png|jpe?g|webp|doc|json)$/i.test(file.name)) {
        setStage('extracting');
        const imported = await importCanvasFile(file, translateImport);
        const first = imported.objects[0]?.data;
        const body = first?.markdown ?? first?.content;
        extractedText = typeof body === 'string' ? body.trim() : '';
      }
      const needsOcr = !extractedText && /\.(pdf|doc|docx|png|jpe?g|webp)$/i.test(file.name);
      setStage(needsOcr ? 'ocr' : 'structuring');
      // A JSON Resume needs no server: it is ALREADY the structured document the
      // extractor exists to recover. Uploading it to have it handed back was a round-trip
      // that could fail — and it made this path behave differently from a drop on the
      // board, which now reads the same file locally and instantly.
      const local = /\.json$/i.test(file.name) ? localJsonResume(await file.text()) : null;
      const parsed = local ?? await importResumeSource(file, extractedText);
      const document = resumeDocumentFromJson(parsed.document);
      const markdown = document ? renderResumeMarkdown(document) : '';
      if (!document || !markdown.trim()) throw new Error('invalid structured resume');
      const embeddedName = typeof document?.basics?.name === 'string' ? document.basics.name.trim() : '';
      const title = embeddedName || fileTitle(file.name);
      const sourceFile = { key: parsed.sourceFileKey, name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size };
      if (family) {
        let next = deriveResume(family, t('importedVersion', { title }), { fromRevisionId: family.activeRevisionId });
        next = updateActiveResume(next, document ? { document } : { markdown, structuredStale: !!activeResumeRevision(next).document });
        next = { ...next, revisions: next.revisions.map((revision) => revision.id === next.activeRevisionId ? { ...revision, sourceFile } : revision) };
        onEdit({ ...resumeNodePatch(next), fileName: file.name, mimeType: file.type, fileSize: file.size, status: t('statusDerived') });
      } else {
        onEdit({ ...resumeNodePatch(createResumeFamily({ title, markdown, document, sourceFile })), fileName: file.name, mimeType: file.type, fileSize: file.size, status: t('statusOriginal') });
      }
      setStage('ready');
      setPendingFile(null);
      onImported();
    } catch {
      const errorKey = /\.pdf$/i.test(file.name) ? 'importErrorPdf'
        : /\.docx?$/i.test(file.name) ? 'importErrorWord'
          : /\.(png|jpe?g|webp)$/i.test(file.name) ? 'importErrorScan'
            : /\.json$/i.test(file.name) ? 'importErrorJson' : 'importUnreadable';
      setError(t(errorKey));
      setStage('review');
    }
  };

  return { pendingFile, stage, error, choose, confirm, cancel: () => setPendingFile(null) };
}
