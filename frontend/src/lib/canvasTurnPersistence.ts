import type { BrainMessage, BrainRunPersistence } from '@seanhogg/builderforce-brain-embedded';
import type { CreationTimelineMessage } from '@/lib/builderforceApi';

/**
 * Where a canvas turn's rows are stored (PRD 51): the canvas SESSION TIMELINE, through the shared run's persistence port.
 *
 * The shared run calls `sendMessages` for everything it saves - the settled reply, a mid-turn narration, each execution STEP
 * (`role: 'tool'`) and a steer. This maps those onto the timeline's rows, so a canvas turn's steps are kept the way the VS Code
 * panel keeps its own and earlier turns keep their tool rows after a reload. It owns no timeline rule of its own: the timeline
 * (`appendTimeline`) is the board's one write path.
 */

export type AppendTimeline = (
  role: 'user' | 'assistant' | 'system',
  body: string,
  metadata?: CreationTimelineMessage['metadata'],
  clientMessageId?: string,
) => string;

export interface CanvasTurnPersistenceDeps {
  appendTimeline: AppendTimeline;
  /** The scope and objects the turn ran against, stamped on every row it writes. */
  scope: { scope: string; objectIds: string[] };
  /** Who the turn's replies are authored by: the Brain, or an invited specialist. */
  author: NonNullable<CreationTimelineMessage['metadata']['authoredBy']>;
  /** Every row of this turn is keyed off one id, so a replayed row never duplicates. */
  rowKey: string;
  /** The tools the turn executed so far, in call order (the reply's rating judges the last). */
  toolsSoFar: () => string[];
  /** Told each assistant reply as it is saved (the settle reads the last one). */
  onReply?: (text: string) => void;
}

function parseMetadata(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try { const parsed = JSON.parse(raw) as unknown; return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}; } catch { return {}; }
}

/** The persistence port a canvas turn hands `startRun`. */
export function canvasTurnPersistence(deps: CanvasTurnPersistenceDeps): BrainRunPersistence {
  let rows = 0;
  let seq = 0;
  return {
    async sendMessages(_chatId, batch): Promise<BrainMessage[]> {
      const saved: BrainMessage[] = [];
      for (const row of batch) {
        rows += 1;
        seq += 1;
        const metadata = parseMetadata(row.metadata);
        const key = row.eventKey ?? `${deps.rowKey}:${row.role}:${rows}`;
        if (row.role === 'tool') {
          const label = typeof metadata.label === 'string' ? metadata.label : 'step';
          deps.appendTimeline('system', label, { ...deps.scope, step: metadata }, key);
        } else if (row.role === 'assistant') {
          const model = typeof metadata.model === 'string' ? metadata.model : undefined;
          const tools = deps.toolsSoFar();
          deps.appendTimeline('assistant', row.content, { ...deps.scope, authoredBy: deps.author, ...(model ? { model } : {}), ...(tools.length ? { tools } : {}) }, key);
          deps.onReply?.(row.content);
        } else {
          deps.appendTimeline(row.role === 'user' ? 'user' : 'system', row.content, { ...deps.scope }, key);
        }
        saved.push({ id: seq, role: row.role, content: row.content, metadata: row.metadata ?? null, seq, createdAt: new Date().toISOString() } as BrainMessage);
      }
      return saved;
    },
  };
}
