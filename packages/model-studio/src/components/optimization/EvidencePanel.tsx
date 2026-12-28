import type { DatasetRow } from '@builderforce/model-artifact';
import { useCallback, useEffect, useRef, useState } from 'react';
import { rowsBuildRequest } from '../../client';
import { builtCounts } from '../dataset/useDatasetBuild';
import { isRoleRequiredError } from '../../studioError';
import { useStudioHost, useStudioRoleGate, useStudioT, type StudioTranslate } from '../../host/ModelStudioHost';
import {
  evidenceBytes, evidenceLimit, evidenceNotices, evidenceSplit, exportEvidence, mergeEvidence, readEvidence, recommendation,
  type Evidence, type ReviewedExample,
} from '../../engine/engineeringEvidence';

type Props = { projectId: string | number; onBuilt?(id: string): void; onLocal?(rows?: DatasetRow[]): void };

function preview(row: Evidence, t: StudioTranslate) {
  const { maxBefore, maxAfter, totalBefore, totalAfter, loopWarnings } = row;
  const input = [
    t('complexity', { maxBefore, maxAfter, totalBefore, totalAfter }),
    loopWarnings === null ? t('unknown') : t('copies', { count: loopWarnings }),
  ].join(' ');
  return { instruction: t('question'), input, output: t(recommendation(row)) };
}

function Review({ row, approved, onReview, onRemove }: {
  row: Evidence;
  approved?: ReviewedExample;
  onReview(digest: string, value?: ReviewedExample): void;
  onRemove(digest: string): void;
}) {
  const t = useStudioT('modelStudio.evidence');
  const { ui: { Button } } = useStudioHost();
  // If the UI language changes, export exactly what the reviewer approved.
  const example = approved?.example ?? preview(row, t);
  return (
    <li style={{ overflowWrap: 'anywhere', marginBlock: 12 }}>
      <small>{t('origin', { revision: row.revision, digest: row.digest })}</small>
      <p>{example.instruction} {example.input}</p>
      <p>{example.output}</p>
      <label>
        <input type="checkbox" checked={!!approved}
          onChange={event => onReview(row.digest, event.target.checked ? { evidence: row, example } : undefined)} />
        {' '}{t('approve')}
      </label>
      <Button size="sm" variant="ghost" onClick={() => onRemove(row.digest)}>{t('remove')}</Button>
    </li>
  );
}

function DatasetUpload({ projectId, onBuilt, approved, setBusy }: Props & {
  approved: ReviewedExample[];
  setBusy(value: boolean): void;
}) {
  const t = useStudioT('modelStudio.evidence');
  const { client, errorText, ui: { Button } } = useStudioHost();
  const gate = useStudioRoleGate('developer');
  const [name, setName] = useState('');
  const [failure, setFailure] = useState('');
  const [built, setBuilt] = useState(new Map<string, boolean>());
  const pending = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const rows = approved.map(item => item.example);
  // JSON strings escape embedded newlines. The same selection in a different order still matches.
  const key = rows.map(row => JSON.stringify(row)).sort().join('\n');
  const disabled = !gate.allowed || !name.trim() || rows.length < 2 || built.has(key);

  async function upload() {
    if (disabled || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure('');
    let id: string;
    try {
      const split = evidenceSplit(rows);
      if (!split) {
        setFailure(t('noSplit'));
        return;
      }
      const dataset = await client.buildDataset({
        ...rowsBuildRequest(projectId, name.trim(), rows), seed: split.seed, evalRatio: split.evalRatio,
      });
      if (!dataset.id || String(dataset.project_id) !== String(projectId)) throw Error();
      id = dataset.id;
      const counts = builtCounts(dataset);
      const valid = !counts || (counts.rows === rows.length && counts.evalRows === split.evalRows &&
        counts.trainRows === rows.length - split.evalRows);
      // An unexpected split still created a server record. Avoid sending the same request again.
      setBuilt(previous => new Map(previous).set(key, valid));
      if (!valid) return;
    } catch (error) {
      setFailure(isRoleRequiredError(error) ? errorText(error) : t('buildFailed'));
      return;
    } finally {
      pending.current = false;
      setBusy(false);
    }
    if (mounted.current) onBuilt?.(id);
  }

  return (
    <div>
      <p>{t('disclosure')}</p>
      <label>{t('datasetName')}{' '}
        <input value={name} maxLength={200} disabled={!gate.allowed} onChange={event => setName(event.target.value)} />
      </label>{' '}
      <Button type="button" size="sm" disabled={disabled} title={gate.hint} onClick={upload}>{t('build')}</Button>
      {gate.hint && <p>{gate.hint}</p>}
      {failure && <p role="alert">{failure}</p>}
      {built.get(key) && <p role="status">{t('built')}</p>}
      {built.get(key) === false && <p role="alert">{t('unexpectedSplit')}</p>}
    </div>
  );
}

function EvidenceReview({ projectId, onBuilt, onLocal }: Props) {
  const t = useStudioT('modelStudio.evidence');
  const { files, ui: { Button } } = useStudioHost();
  const local = useStudioT('modelStudio.container');
  const [rows, setRows] = useState<Evidence[]>([]);
  const [reviews, setReviews] = useState(new Map<string, ReviewedExample>());
  const [notice, setNotice] = useState<typeof evidenceNotices[number]>();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function pick(file: File) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      if (file.size > evidenceBytes) throw Error();
      const incoming = readEvidence(await file.text(), projectId);
      const merged = mergeEvidence(rows, incoming);
      if (merged.length !== rows.length + incoming.length) setNotice('duplicate');
      setRows(merged);
    } catch {
      setNotice('invalid');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const mark = useCallback((digest: string, entry?: ReviewedExample) => {
    onLocal?.();
    setReviews(current => {
      const next = new Map(current);
      if (entry) next.set(digest, entry);
      else next.delete(digest);
      return next;
    });
  }, [onLocal]);

  const remove = useCallback((digest: string) => {
    mark(digest);
    setRows(list => list.filter(row => row.digest !== digest));
  }, [mark]);

  const approved = rows.flatMap(row => reviews.get(row.digest) ?? []);

  async function save(archive: boolean) {
    if (lock.current || !reviews.size) return;
    lock.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const text = exportEvidence(approved, projectId, archive);
      const blob = new Blob([text], { type: archive ? 'application/json' : 'application/x-ndjson' });
      await files.saveBlob(blob, archive ? 'engineering-evidence.json' : 'engineering-examples.jsonl');
    } catch {
      setNotice('saveFailed');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <details>
      <summary style={{ cursor: 'pointer' }}>{t('title')}</summary>
      <p>{t('how', { limit: evidenceLimit })}</p>
      <p>{t('privacy')}</p>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <label>{t('choose')}{' '}
          <input type="file" style={{ maxWidth: '100%' }} accept="application/json,.json" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pick(file);
          }} />
        </label>
        {notice && <p role="alert">{t(notice)}</p>}
        {!!rows.length && <>
          <ol style={{ paddingInlineStart: 22 }}>
            {rows.map(row => <Review key={row.digest} row={row} approved={reviews.get(row.digest)}
              onReview={mark} onRemove={remove} />)}
          </ol>
          <p role="status">{t('reviewed', { count: reviews.size, total: rows.length })}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button size="sm" disabled={!reviews.size} onClick={() => save(true)}>{t('archive')}</Button>
            <Button size="sm" variant="primary" disabled={!reviews.size} onClick={() => save(false)}>{t('export')}</Button>
          </div>
          {onLocal ? <Button size="sm" variant="primary" disabled={approved.length < 2}
            onClick={() => onLocal(approved.map(item => item.example))}>{local('useApproved')}</Button> : <p>{t('next')}</p>}
        </>}
        {!onLocal && <div hidden={!rows.length}>
          <DatasetUpload projectId={projectId} approved={approved} setBusy={setBusy} onBuilt={onBuilt} />
        </div>}
      </fieldset>
    </details>
  );
}

/** No origin-wide cache. Only a deliberate file import can restore records to a fresh project session. */
export function EvidencePanel(props: Props) {
  return <EvidenceReview key={props.projectId} {...props} />;
}
