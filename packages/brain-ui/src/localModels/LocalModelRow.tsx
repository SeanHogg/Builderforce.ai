/**
 * ONE on-device model in the picker — presentational. It renders a catalog row in its
 * state and reports intent; it holds no store and knows no host.
 *
 *   absent       → "Download (1.2 GB)"
 *   downloading  → a progress bar and Cancel
 *   ready        → selectable; Remove behind the overflow (⋯)
 *   unsupported  → inert, saying why in the host's words
 */
import { useState } from 'react';
import type { LocalModelRow as LocalModelRowData } from '@seanhogg/builderforce-brain-embedded';
import type { LocalModelLabels } from './labels';
import { fill } from '../spend/format';
import { backendBadge, diskBadge, downloadActionLabel, isBuiltInRow, localModelMeta, progressPercent, unsupportedReason } from './localModelView';

export interface LocalModelRowProps {
  row: LocalModelRowData;
  labels: LocalModelLabels;
  /** This row is the pinned model. */
  active: boolean;
  /** Its last download failed. */
  failed?: boolean;
  /** BCP 47 locale for numbers; the runtime's when omitted. */
  locale?: string;
  onSelect(ref: string): void;
  onDownload(ref: string): void;
  onCancel(ref: string): void;
  onRemove(ref: string): void;
}

export function LocalModelRow({ row, labels, active, failed, locale, onSelect, onDownload, onCancel, onRemove }: LocalModelRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const ready = row.state === 'ready';
  /** Its bytes are here: Remove is offered (an unfit model the person downloaded too). */
  const builtIn = isBuiltInRow(row);
  /** The browser owns the built-in model's bytes — there is nothing to remove here. */
  const removable = !builtIn && (ready || (row.state === 'unsupported' && row.downloaded === true));
  const percent = progressPercent(row);
  /** No progress known (a download that began before a reload): show an indeterminate bar. */
  const indeterminate = row.progress === undefined;
  const progressText = indeterminate ? labels.localDownloadingUnknown : fill(labels.localDownloading, { percent });
  const meta = localModelMeta(row, labels, locale);
  const backend = backendBadge(row, labels);
  const disk = diskBadge(row, labels);

  return (
    <li className={`bf-lmodel${active ? ' is-active' : ''}${row.state === 'unsupported' ? ' is-unsupported' : ''}`} data-state={row.state}>
      <button
        type="button"
        className="bf-lmodel__main"
        disabled={!ready}
        aria-pressed={ready ? active : undefined}
        onClick={() => onSelect(row.ref)}
      >
        <span className="bf-lmodel__name">
          {row.label}
          {row.tools && <span className="bf-lmodel__badge">{labels.localTools}</span>}
          {backend && <span className="bf-lmodel__badge" data-backend={row.backend}>{backend}</span>}
          {disk && <span className="bf-lmodel__badge">{disk}</span>}
        </span>
        <span className="bf-lmodel__meta">{meta}</span>
        {row.state === 'unsupported' && <span className="bf-lmodel__reason">{unsupportedReason(row, labels)}</span>}
        {failed && row.state === 'absent' && <span className="bf-lmodel__reason" role="alert">{labels.localDownloadFailed}</span>}
      </button>

      {row.state === 'absent' && (
        <button type="button" className="bf-lmodel__action" onClick={() => onDownload(row.ref)}>
          {downloadActionLabel(row, labels)}
        </button>
      )}

      {row.state === 'downloading' && (
        <div className="bf-lmodel__progress">
          <div
            className={`bf-lmodel__bar${indeterminate ? ' is-indeterminate' : ''}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            {...(indeterminate ? {} : { 'aria-valuenow': percent })}
            aria-label={progressText}
          >
            <span className="bf-lmodel__fill" style={indeterminate ? undefined : { width: `${percent}%` }} />
          </div>
          <span className="bf-lmodel__pct">{progressText}</span>
          {/* A download the browser runs itself (started before a reload) cannot be cancelled from here. */}
          {!(indeterminate && builtIn) && (
            <button type="button" className="bf-lmodel__action" onClick={() => onCancel(row.ref)}>
              {labels.localCancel}
            </button>
          )}
        </div>
      )}

      {removable && (
        <div className="bf-lmodel__more">
          <button
            type="button"
            className="bf-lmodel__kebab"
            aria-label={labels.localMoreActions}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            ⋯
          </button>
          {menuOpen && (
            <button
              type="button"
              className="bf-lmodel__action bf-lmodel__action--danger"
              onClick={() => {
                setMenuOpen(false);
                onRemove(row.ref);
              }}
            >
              {labels.localRemove}
            </button>
          )}
        </div>
      )}
    </li>
  );
}
