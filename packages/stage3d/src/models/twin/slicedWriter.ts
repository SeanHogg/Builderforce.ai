/**
 * An exporter plugin that lets the page draw and answer while a file is written: `GLTFExporter` goes from node to node without a stop
 * of its own, and waits for none of its plugins' node hooks, so the turn is given before each node. Once `signal` aborts, the writing
 * ends and its reason is thrown. One mesh is still written in one go.
 */

import type { Object3D } from 'three';
import type { GLTFExporterPlugin, GLTFWriter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createTimeBudget } from '@builderforce/code/schedule';
import { SLICE_MS } from '../mesh/steps';

/** The part of the writer its types leave out. */
interface WriterInside {
  processNodeAsync: (object: Object3D) => Promise<number>;
}

export const slicedWriter = (signal?: AbortSignal) => (writer: GLTFWriter): GLTFExporterPlugin => {
  const inside = writer as unknown as WriterInside;
  const write = inside.processNodeAsync.bind(writer);
  const budget = createTimeBudget({ budgetMs: SLICE_MS });
  inside.processNodeAsync = async (object) => {
    if (budget.due()) await budget.pause();
    signal?.throwIfAborted();
    return write(object);
  };
  return {};
};
