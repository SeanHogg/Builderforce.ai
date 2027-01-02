import type { CreationFlowNode } from './CreationNode';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { CreationNodeData } from './types';
import type { CreationTimelineMessage } from '@/lib/builderforceApi';

export type MergeItem = { key: string; source: CreationFlowNode; target: CreationFlowNode | null; choice: 'branch' | 'parent' };

export type MergeReview = { parentId: string; parentRevision: number; parentNodes: CreationFlowNode[]; parentEdges: Edge[]; items: MergeItem[] };

export type FramePreset = { id: string; name: string; data: CreationNodeData };

export type CanvasTimelineMessage = Pick<CreationTimelineMessage, 'clientMessageId' | 'messageRole' | 'body' | 'createdAt'> & { id?: number; metadata?: CreationTimelineMessage['metadata'] };

export type BrowserSpeechRecognition = { lang: string; interimResults: boolean; onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void };

/** Connect in hand, by object id. `to`: both ends are chosen, and the World's bar asks which way out of `from` it leaves by. */
export type ConnectingState = { from: string | null; to?: string };
/** The two objects, by id, whose connection shows its details at the World's bar. */
export type OpenStreet = { one: string; other: string };

export type AccountGate ={ title: string; description: string; action: string };
