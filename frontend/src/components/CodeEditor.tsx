import { Icon } from '@/components/ui/Icon';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getLanguage } from '@/lib/utils';
import { recordedFailure } from '@/lib/reportError';
import type { OnMount } from '@monaco-editor/react';
import { MonacoEdit } from '@builderforce/code-editor';
import { ChunkErrorBoundary } from '@/components/ChunkErrorBoundary';
import { loadMonacoReact } from '@/lib/monaco/bundledMonaco';
import type * as Y from 'yjs';
import { onEditorRevealRequested, takeEditorReveal } from '@/lib/workspace/editorReveal';

/**
 * The web IDE's editor: the ONE code editor's Monaco edit (`@builderforce/code-editor`, loaded from the app's own bundle),
 * plus what is the IDE's own, the Yjs binding of the open file's model and "reveal this line" (a search result, a diagnostic).
 */

interface CodeEditorProps {
  filePath?: string;
  content: string;
  onChange: (value: string) => void;
  ydoc?: Y.Doc | null;
  /**
   * Prefix for the Monaco model path. Monaco caches one model per Uri globally,
   * so without a per-project prefix a same-named file (e.g. package.json) in a
   * second project would reuse the first project's model and show its content.
   */
  modelNamespace?: string;
}

type MonacoEditorInstance = Parameters<OnMount>[0];
type MonacoInstance = Parameters<OnMount>[1];

export function CodeEditor({ filePath, content, onChange, ydoc, modelNamespace }: CodeEditorProps) {
  const t = useTranslations('codeEditor');
  const editorRef = useRef<MonacoEditorInstance | null>(null);
  const monacoRef = useRef<MonacoInstance | null>(null);
  // Bumped on every editor mount so the Yjs binding effect re-runs against the
  // fresh instance (e.g. after closing all files and reopening one).
  const [mountToken, setMountToken] = useState(0);
  // Per-project Monaco model path. Falls back to the bare path when no namespace.
  const modelPath = filePath && (modelNamespace ? `${modelNamespace}/${filePath}` : filePath);

  const handleMount = (editor: MonacoEditorInstance, monaco: MonacoInstance) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setMountToken((n) => n + 1);
  };

  // Bind the active file's Monaco model to its Yjs text. The editor remounts per
  // file (key={modelPath}), so onMount fires per file and bumps mountToken; this
  // effect (re)binds against the fresh instance. Empty shared docs are seeded
  // from the persisted content so the binding never blanks a file. Inert when
  // collaboration is unconfigured (ydoc is null) — the common case.
  useEffect(() => {
    const editor = editorRef.current;
    if (!mountToken || !editor || !ydoc || !filePath || !modelPath) return;
    let binding: { destroy: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const { MonacoBinding } = await import('y-monaco');
        if (cancelled) return;
        // Bind to the model for THIS exact path, not `editor.getModel()`: during a
        // file switch the editor's active model can still be the PREVIOUS file's
        // (model swap vs this effect race), and binding `filePath`'s shared text to
        // the wrong model cross-wires content — one file's edits land in another
        // (the "updating the wrong files" / HTML-into-package.json corruption).
        const monaco = monacoRef.current;
        const model =
          (monaco ? monaco.editor.getModel(monaco.Uri.parse(modelPath)) : null) ?? editor.getModel();
        if (!model) return;
        const yText = ydoc.getText(filePath);
        if (yText.length === 0 && content) {
          ydoc.transact(() => yText.insert(0, content));
        }
        // Only wire cursor/selection sync through the editor when it is actually
        // showing this model; otherwise bind the model alone (no editor awareness).
        const editors = editor.getModel() === model ? new Set([editor]) : new Set<MonacoEditorInstance>();
        binding = new MonacoBinding(yText, model, editors as Set<MonacoEditorInstance>);
      } catch (e) {
        recordedFailure('Binding the editor to the shared Yjs document', undefined)(e);
      }
    })();
    return () => {
      cancelled = true;
      binding?.destroy();
    };
    // `content` is intentionally excluded: it changes on every keystroke and we
    // only seed on (re)bind, not on edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filePath, modelPath, ydoc, mountToken]);

  // Show a requested line (a search result, a diagnostic): on mount for this file,
  // or later while it is already open. See lib/workspace/editorReveal.ts.
  useEffect(() => {
    const editor = editorRef.current;
    if (!mountToken || !editor || !filePath) return undefined;
    const reveal = () => {
      const line = takeEditorReveal(filePath);
      if (line === undefined) return;
      editor.revealLineInCenter(line);
      editor.setPosition({ lineNumber: line, column: 1 });
      editor.focus();
    };
    reveal();
    return onEditorRevealRequested((path) => { if (path === filePath) reveal(); });
  }, [filePath, mountToken]);

  if (!filePath || !modelPath) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-deep)] text-[var(--text-muted)]">
        <div className="text-center">
          <div className="text-4xl mb-4"><Icon source="📝" size="1em" /></div>
          <p>{t('selectFile')}</p>
        </div>
      </div>
    );
  }

  // ONE editor everywhere. It remounts per file (keyed on the model path), so each file has its own editor instance and
  // a single model, and `value` can only ever land on its own model. onMount fires per file, which bumps mountToken and
  // (re)binds Yjs.
  return (
    <ChunkErrorBoundary compact>
      <MonacoEdit
        path={modelPath}
        text={content}
        onChange={onChange}
        onMount={handleMount}
        language={getLanguage(filePath)}
        load={loadMonacoReact}
        loading={<div className="h-full flex items-center justify-center text-sm" style={{ background: 'var(--bg-deep)', color: 'var(--text-muted)' }}>{t('loading')}</div>}
      />
    </ChunkErrorBoundary>
  );
}
