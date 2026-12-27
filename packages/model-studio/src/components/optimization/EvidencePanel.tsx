import { useRef, useState } from 'react';
import { useStudioHost, useStudioT, type StudioTranslate } from '../../host/ModelStudioHost';
import {
  evidenceBytes, evidenceLimit, evidenceNotices, exportEvidence, mergeEvidence, readEvidence, recommendation,
  type Evidence, type ReviewedExample,
} from '../../engine/engineeringEvidence';

type Props = { projectId: string | number };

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
  onReview(value?: ReviewedExample): void;
  onRemove(): void;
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
          onChange={event => onReview(event.target.checked ? { evidence: row, example } : undefined)} />
        {' '}{t('approve')}
      </label>
      <Button size="sm" variant="ghost" onClick={onRemove}>{t('remove')}</Button>
    </li>
  );
}

function EvidenceReview({ projectId }: Props) {
  const t = useStudioT('modelStudio.evidence');
  const { files, ui: { Button } } = useStudioHost();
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

  function mark(digest: string, entry?: ReviewedExample) {
    setReviews(current => {
      const next = new Map(current);
      if (entry) next.set(digest, entry);
      else next.delete(digest);
      return next;
    });
  }

  async function save(archive: boolean) {
    if (lock.current || !reviews.size) return;
    lock.current = true;
    setBusy(true);
    setNotice(undefined);
    try {
      const approved = rows.flatMap(row => reviews.get(row.digest) ?? []);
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
              onReview={entry => mark(row.digest, entry)}
              onRemove={() => {
                mark(row.digest);
                setRows(list => list.filter(r => r.digest !== row.digest));
              }} />)}
          </ol>
          <p role="status">{t('reviewed', { count: reviews.size, total: rows.length })}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button size="sm" disabled={!reviews.size} onClick={() => save(true)}>{t('archive')}</Button>
            <Button size="sm" variant="primary" disabled={!reviews.size} onClick={() => save(false)}>{t('export')}</Button>
          </div>
          <p>{t('next')}</p>
        </>}
      </fieldset>
    </details>
  );
}

/** No origin-wide cache. Only a deliberate file import can restore records to a fresh project session. */
export function EvidencePanel({ projectId }: Props) {
  return <EvidenceReview key={projectId} projectId={projectId} />;
}
