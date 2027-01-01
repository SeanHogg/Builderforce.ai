/*
 * No `'use client'` — mounted only inside surfaces reached through a
 * `dynamic(..., { ssr: false })` import, since WebGL has no server-side render.
 */
import { useEffect, useMemo, useState } from 'react';
import { InstancedMesh, Mesh, MeshStandardMaterial, SkinnedMesh, type Object3D } from 'three';
import type { ImportedModel } from '../models/index';
import type { FurniturePaint } from './furnitureShapes';
import { holdModel, type ReadModelFile } from './modelCache';
import type { RenderFurnitureModel, RoomFurnitureModelArgs } from './RoomFurnitureMesh';
import { RoomItemCaption } from './RoomItemCaption';

/**
 * AN UPLOADED MODEL IN THE ROOM, drawn from its own file at its own size. The ONE component the web app and the editor draw it with;
 * a host only says how to read a file and what to call the two states a person can see: still loading, and not readable. In both the
 * piece's box stands in, so it can still be picked, moved and removed.
 */

/** The two words over the box, in the reader's language. */
export interface UploadedModelWords {
  loading: string;
  failed: string;
}

/** A model that was read, or why it cannot be drawn (the engine's refusal, or whatever else went wrong). */
type ReadModel = { model: ImportedModel } | { model: null; error: unknown };

/**
 * The model for a file, shared with every piece that shows it; null while it loads. One that found no room for its pictures answers with
 * the refusal, and with the model once there is room.
 */
export function useUploadedModel(readFile: ReadModelFile, { url, format }: RoomFurnitureModelArgs['model']): ReadModel | null {
  const [loaded, setLoaded] = useState<({ of: string } & ReadModel) | null>(null);
  const of = `${format}|${url}`;
  useEffect(() => {
    /** The try that counts; null once nobody asks. */
    let latest: Promise<ImportedModel> | null = null;
    const follow = (tried: Promise<ImportedModel>): void => {
      latest = tried;
      tried.then(
        (model) => { if (latest === tried) setLoaded({ of, model }); },
        (error: unknown) => {
          if (latest !== tried) return;
          // The room says that it failed, and the Room designer why, for the picked piece; here it is for whoever looks into it.
          console.error('[stage3d] the uploaded model could not be drawn', url, error);
          setLoaded({ of, model: null, error });
        },
      );
    };
    const held = holdModel(readFile, { url, format }, follow);
    follow(held.model);
    return () => {
      latest = null;
      held.release();
    };
  }, [readFile, url, format, of]);
  // A model only counts while it is the one being asked for, so a stale one is never drawn.
  return loaded?.of === of ? loaded : null;
}

const notPicked = (): void => undefined;

/** This piece's own copy of the tree. Its geometry and textures stay the shared model's. */
function instanceOf(model: ImportedModel, paint: MeshStandardMaterial | null): Object3D {
  const copy = model.instance();
  copy.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
    // A pointer would be tested against every triangle on every move: the box around the model is picked instead.
    object.raycast = notPicked;
    if (paint) object.material = paint;
  });
  return copy;
}

/** Give back what a renderer keeps for this copy alone: where the joints of its skeletons are, and where its GPU instances stand. */
function freeCopy(copy: Object3D): void {
  copy.traverse((object) => {
    if (object instanceof SkinnedMesh) object.skeleton.dispose();
    if (object instanceof InstancedMesh) object.dispose();
  });
}

function usePaint({ color, roughness, metalness }: FurniturePaint, wanted: boolean): MeshStandardMaterial | null {
  const paint = useMemo(() => (wanted ? new MeshStandardMaterial({ color, roughness, metalness, flatShading: true }) : null), [wanted, color, roughness, metalness]);
  useEffect(() => () => { paint?.dispose(); }, [paint]);
  return paint;
}

function ModelInstance({ model, paint, scale }: { model: ImportedModel; paint: FurniturePaint; scale: [number, number, number] }) {
  const own = usePaint(paint, model.paintable);
  const object = useMemo(() => instanceOf(model, own), [model, own]);
  // A copy that is drawn again after this, as in strict mode, makes them anew.
  useEffect(() => () => { freeCopy(object); }, [object]);
  const [width, height, depth] = model.report.size;
  return (
    <group scale={scale}>
      {/* Shared with the other pieces that show this file, so taking this one down must not free it (`modelCache.ts` does). */}
      <primitive object={object} dispose={null} />
      {/* Not drawn, but still picked. */}
      <mesh visible={false} position={[0, height / 2, 0]}>
        <boxGeometry args={[width, height, depth]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}

export function UploadedModel({ readFile, words, model, paint, fallback, scale, height }: RoomFurnitureModelArgs & { readFile: ReadModelFile; words: UploadedModelWords }) {
  const loaded = useUploadedModel(readFile, model);
  if (loaded?.model) return <ModelInstance model={loaded.model} paint={paint} scale={scale} />;
  return (
    <>
      {fallback}
      <RoomItemCaption position={[0, height + 0.25, 0]} title={loaded ? words.failed : words.loading}
        testId={loaded ? 'uploaded-model-failed' : 'uploaded-model-loading'} />
    </>
  );
}

/** What a host hands the room to have uploaded models drawn (`RoomFurnitureLayer.renderModel`). Keep it between renders. */
export const uploadedModelRenderer = (readFile: ReadModelFile, words: UploadedModelWords): RenderFurnitureModel =>
  // Keyed by its file: another model in the same piece starts over.
  (args) => <UploadedModel key={args.model.url} readFile={readFile} words={words} {...args} />;
