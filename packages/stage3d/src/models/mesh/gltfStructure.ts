/**
 * THE ONE CHECK OF HOW A glTF DOCUMENT IS BUILT, straight after its text is parsed and before anything reads it: how long its lists
 * are, and that what is read as a number, a list or an entry is one. So no reader asks again, and the work of all of them has a limit,
 * whatever the file holds. The limits are the same for every file, new, stored or ours, and far above what an exporter writes
 * (`MODEL_LIMITS.listed`).
 */

import { withinModelLimit, ModelRefused } from '../modelLimits';
import { isObject, type GltfObject } from './gltfDocument';
import { STEP_CHARACTERS, STEP_ITEMS, type Steps } from './steps';

// ─── The text ────────────────────────────────────────────────────────────────

const [QUOTE, COLON, COMMA, BACKSLASH] = [...'":,\\'].map((letter) => letter.charCodeAt(0));
const OPENS: ReadonlySet<number> = new Set([...'{['].map((letter) => letter.charCodeAt(0)));
const CLOSES: ReadonlySet<number> = new Set([...'}]'].map((letter) => letter.charCodeAt(0)));

/** Where the text that starts after a quote ends: at the next quote that is not itself a part of it. */
function endOfText(json: string, from: number): number {
  for (let end = json.indexOf('"', from); end >= 0; end = json.indexOf('"', end + 1)) {
    let before = end;
    while (json.charCodeAt(before - 1) === BACKSLASH) before -= 1;
    if ((end - before) % 2 === 0) return end;
  }
  return json.length;
}

/**
 * Count what is in a JSON text before it is parsed, which goes in one go: its values, the different names in it, and how deep they are
 * in one another. Whether it is JSON at all is for the parser to say.
 */
function* checkText(json: string): Steps<void> {
  const names = new Set<string>();
  let [values, depth, deepest, stopped] = [0, 0, 0, 0];
  let said: [start: number, end: number] = [0, 0];
  const judge = (): void => {
    withinModelLimit('values', values);
    withinModelLimit('listed', names.size);
    withinModelLimit('nesting', deepest);
  };
  for (let at = 0; at < json.length; at += 1) {
    const letter = json.charCodeAt(at);
    if (letter === QUOTE) {
      said = [at + 1, endOfText(json, at + 1)];
      at = said[1];
    } else if (letter === COLON) names.add(json.slice(...said));
    else if (letter === COMMA) values += 1;
    else if (OPENS.has(letter)) {
      values += 1;
      depth += 1;
      deepest = Math.max(deepest, depth);
    } else if (CLOSES.has(letter)) depth -= 1;
    if (at - stopped < STEP_CHARACTERS) continue;
    stopped = at;
    judge();
    yield;
  }
  judge();
}

// ─── The document ────────────────────────────────────────────────────────────

/** Refuses a value that is there and is not what it should be. Answers how many things it looked at. */
type Value = (value: unknown) => number;
interface Block { fields: Fields }
interface List { entries: Fields }
type Fields = Readonly<{ [name: string]: Value | Block | List }>;

const broken = (): ModelRefused => new ModelRefused('malformed');
const isNumber = (value: unknown): value is number => typeof value === 'number';

const number: Value = (value) => {
  if (!isNumber(value)) throw broken();
  return 1;
};
const listOf = (isEntry: (value: unknown) => boolean): Value => (value) => {
  if (!Array.isArray(value)) throw broken();
  withinModelLimit('listed', value.length);
  if (!value.every(isEntry)) throw broken();
  return value.length;
};
/** What is not finite has no number in JSON: an exporter writes null. */
const numbers = listOf((value) => value === null || isNumber(value));
const indices = listOf(isNumber);
/** Lists by what they are for. */
const lists: Value = (value) => {
  if (!isObject(value)) return 1;
  let count = 0;
  for (const name in value) count += number(value[name]);
  withinModelLimit('listed', count);
  return count;
};
/** One that is no object moves nothing. */
const targets: Value = (value) => {
  if (!Array.isArray(value)) throw broken();
  withinModelLimit('listed', value.length);
  return (value as unknown[]).reduce<number>((count, target) => count + lists(target), value.length);
};
const texture: Block = { fields: { index: number, texCoord: number, scale: number, strength: number } };
const inData = { bufferView: number, byteOffset: number, componentType: number };

/** Every field the readers take, and what it is. Any other one is the author's own. */
const DOCUMENT: Fields = {
  scene: number,
  scenes: { entries: { nodes: indices } },
  nodes: {
    entries: {
      children: indices, mesh: number, skin: number, matrix: numbers, translation: numbers, rotation: numbers, scale: numbers, weights: numbers,
      extensions: { fields: { EXT_mesh_gpu_instancing: { fields: { attributes: lists } } } },
    },
  },
  meshes: { entries: { weights: numbers, primitives: { entries: { mode: number, indices: number, material: number, attributes: lists, targets } } } },
  skins: { entries: { joints: indices, inverseBindMatrices: number } },
  accessors: {
    entries: { ...inData, count: number, min: numbers, max: numbers, sparse: { fields: { count: number, indices: { fields: inData }, values: { fields: inData } } } },
  },
  bufferViews: { entries: { buffer: number, byteOffset: number, byteLength: number, byteStride: number } },
  buffers: { entries: {} },
  materials: {
    entries: {
      emissiveFactor: numbers, alphaCutoff: number, normalTexture: texture, occlusionTexture: texture, emissiveTexture: texture,
      pbrMetallicRoughness: {
        fields: { baseColorFactor: numbers, metallicFactor: number, roughnessFactor: number, baseColorTexture: texture, metallicRoughnessTexture: texture },
      },
    },
  },
  textures: { entries: { source: number, sampler: number, extensions: { fields: { EXT_texture_webp: { fields: { source: number } } } } } },
  samplers: { entries: { magFilter: number, minFilter: number, wrapS: number, wrapT: number } },
  images: { entries: { bufferView: number } },
  animations: { entries: {} },
};

/** Look at every field that is read, once. Lists of one kind are counted together: all primitives of the document, whatever mesh they are in. */
function* checkFields(document: GltfObject): Steps<void> {
  const counts = new Map<List, number>();
  /** Lists that are not looked through yet, each with how far it is. The last one is gone on with. */
  const pending: { blocks: readonly unknown[]; at: number; fields: Fields }[] = [{ blocks: [document], at: 0, fields: DOCUMENT }];
  let looked = 0;
  for (let next = pending.at(-1); next; next = pending.at(-1)) {
    if (next.at === next.blocks.length) {
      pending.pop();
      continue;
    }
    const { fields } = next;
    const block = next.blocks[next.at];
    next.at += 1;
    if (!isObject(block)) throw broken();
    for (const name in fields) {
      const value = block[name];
      const kind = fields[name]!;
      looked += 1;
      if (value === undefined || value === null) continue;
      if (typeof kind === 'function') looked += kind(value);
      else if ('entries' in kind) {
        if (!Array.isArray(value)) throw broken();
        const count = (counts.get(kind) ?? 0) + value.length;
        counts.set(kind, count);
        withinModelLimit('listed', count);
        pending.push({ blocks: value, at: 0, fields: kind.entries });
      } else if (isObject(value)) pending.push({ blocks: [value], at: 0, fields: kind.fields });
    }
    if (looked < STEP_ITEMS) continue;
    looked = 0;
    yield;
  }
}

function parsed(json: string): GltfObject | null {
  try {
    const document: unknown = JSON.parse(json);
    return isObject(document) ? document : null;
  } catch (error) {
    // Not JSON is an answer here, not a fault: the caller says "unreadable" in its own way.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

/** A glTF document from its text, soundly built, or null when it is not one. Throws `ModelRefused` for one that is too much or broken. */
export function* gltfJsonSteps(json: string): Steps<GltfObject | null> {
  yield* checkText(json);
  const document = parsed(json);
  yield;
  if (document) yield* checkFields(document);
  return document;
}
