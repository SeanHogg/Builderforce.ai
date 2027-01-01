/**
 * WHAT IS READ OF A MODEL FILE, off the page (`readInWorker.ts`): one job for each use of it. Each answers with nothing of the file as it
 * came, only with what was checked, written anew: a GLB of our own (`packedGlb.ts`) or plain lists of numbers. So what the page reads
 * after it is bounded, whatever the file was.
 */

import { meshPreviewSteps } from '../mesh/meshPreview';
import type { Steps } from '../mesh/steps';
import type { ModelRefused, ModelWarning } from '../modelLimits';
import { openModelSteps, type ModelFile, type OpenAs, type OpenedModel } from '../openModel';
import { packedGlb } from '../packedGlb';
import type { TwinDocument } from '../twin/twinDocument';
import type { TwinModelParts } from '../twin/twinModel';
import { readModelParts } from '../twin/twinModelRead';
import { readTwinSteps } from '../twin/twinRead';

interface AskModel extends OpenAs {
  file: ModelFile;
}

/** What is known of a file, in a form that survives a message. */
export interface ReadFacts extends Omit<OpenedModel, 'content' | 'facts'>, Omit<OpenedModel['facts'], 'overAsPiece' | 'warnings'> {
  overAsPiece: Pick<ModelRefused, 'code' | 'detail'> | null;
  warnings: ModelWarning[];
}

interface ShownModel extends ReadFacts {
  content: { kind: 'gltf'; glb: ArrayBuffer } | { kind: 'mesh'; parts: TwinModelParts };
  /** The arrangement in a file of ours; null for any other one. */
  twin: TwinDocument | null;
}

export interface PlainModel extends ReadFacts {
  parts: TwinModelParts;
}

function factsOf({ format, unit, fit, left, facts: { overAsPiece, warnings, ...counts } }: OpenedModel, more: Iterable<ModelWarning> = []): ReadFacts {
  return {
    format, unit, fit, left, ...counts, warnings: [...new Set([...warnings, ...more])],
    overAsPiece: overAsPiece && { code: overAsPiece.code, detail: overAsPiece.detail },
  };
}

/** A model that is to be shown: what the loader is given, and the arrangement it holds unless it is to stand as one piece. */
export function* shownModelSteps({ file, ...as }: AskModel): Steps<ShownModel> {
  const opened = yield* openModelSteps(file, { ...as, leaveOut: true });
  const { content } = opened;
  if (content.kind === 'mesh') return { ...factsOf(opened), content, twin: null };
  // Read first: a broken arrangement is refused before its geometry is written.
  const { twin, warnings } = as.asPiece ? { twin: null, warnings: [] } : yield* readTwinSteps(content.source);
  return { ...factsOf(opened, warnings), twin, content: { kind: 'gltf', glb: yield* packedGlb(content.source, content.roots) } };
}

/** A model as plain data, to embed it in a twin. */
export function* plainModelSteps({ file, ...as }: AskModel): Steps<PlainModel> {
  const opened = yield* openModelSteps(file, as);
  const { content } = opened;
  if (content.kind === 'mesh') return { ...factsOf(opened), parts: content.parts };
  const warnings = new Set<ModelWarning>();
  const parts = yield* readModelParts(content.source, content.roots, (warning) => { warnings.add(warning); });
  return { ...factsOf(opened, warnings), parts };
}

export const READER_JOBS = { shown: shownModelSteps, plain: plainModelSteps, preview: meshPreviewSteps };
export type ReaderJobs = typeof READER_JOBS;
