import { useEffect, useMemo, useRef, useState } from 'react';
import type { Canvas3DCard } from '@/lib/canvas/canvas3d';
import { loadMeshTriangles, meshProjectionUrl } from '@/lib/meshPreviewCache';

type Triangles = Awaited<ReturnType<typeof loadMeshTriangles>>;
/** A card that shows a file: its id, and the file's address and format. */
type Shown = readonly [id: string, url: string, format: string];

const NO_MESHES: ReadonlyMap<string, Triangles> = new Map();
const fileOf = ([, url, format]: Shown): string => JSON.stringify([url, format]);

/**
 * Generated meshes, drawn from where the camera actually is: a picture for each card that has one, by the card's id.
 *
 * Without this a model3d object shows a picture taken at one fixed angle: the scene turns and the object in it does not, which is a
 * photograph on a card rather than a thing in a space. Each file is read once (`meshPreviewCache`) and shown as soon as it is there;
 * when the camera has settled at another angle only the projection is redone. What is still being read for a card that has gone, or
 * for a view that is closed, is ended.
 */
export function useMeshPreviews(cards: readonly Pick<Canvas3DCard, 'id' | 'geometry'>[], { yaw, pitch }: { yaw: number; pitch: number }): Readonly<Record<string, string>> {
  // Keyed on WHICH files are in the scene rather than on the card objects, so dragging an object does not read anything again.
  const key = JSON.stringify(cards.flatMap(({ id, geometry }) => (geometry?.url ? [[id, geometry.url, geometry.format ?? '']] : [])));
  const shown = useMemo(() => JSON.parse(key) as Shown[], [key]);
  const [meshes, setMeshes] = useState(NO_MESHES);
  /** What ends each file's read, by the file. It stays here once the file is read. */
  const reads = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const asked = reads.current;
    const files = new Map(shown.map((card) => [fileOf(card), card]));
    for (const [file, ending] of [...asked]) {
      if (files.has(file)) continue;
      asked.delete(file);
      ending.abort();
    }
    setMeshes((known) => ([...known.keys()].every((file) => files.has(file)) ? known : new Map([...known].filter(([file]) => files.has(file)))));
    for (const [file, [, url, format]] of files) {
      if (asked.has(file)) continue;
      const ending = new AbortController();
      asked.set(file, ending);
      void loadMeshTriangles(url, format, ending.signal).then((triangles) => {
        if (!ending.signal.aborted && triangles.length) setMeshes((known) => new Map(known).set(file, triangles));
      });
    }
  }, [shown]);

  useEffect(() => {
    const asked = reads.current;
    return () => {
      for (const ending of asked.values()) ending.abort();
      asked.clear();
    };
  }, []);

  return useMemo(() => Object.fromEntries(shown.flatMap((card) => {
    const triangles = meshes.get(fileOf(card));
    // The card lies flat in the space, so the mesh is drawn from the camera's own direction written in the board's frame: the same
    // turntable angle, and the opposite elevation, because the board measures Y down the screen.
    const picture = triangles ? meshProjectionUrl(triangles, yaw, -pitch) : null;
    return picture ? [[card[0], picture] as const] : [];
  })), [shown, meshes, yaw, pitch]);
}
