/** A drawing's text marks, each lying on the ground where it was written, over the cards like the rest of the ink. */

import { useEffect, useMemo } from 'react';
import { DoubleSide, MeshBasicMaterial } from 'three';
import { useCanvasTexture } from '../board/canvasTexture';
import { useShapeGeometry } from '../worldShapes';
import { paintWords, wordsPicture, type WordsMark } from './inkWords';
import { toneOf } from './ribbons';

/** A context that only measures; null where there is no canvas (a server render), and then the words are not drawn. */
function measuring(): CanvasRenderingContext2D | null {
    return typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
}

export function FieldWords({ mark, y, order, opacity }: { mark: WordsMark; y: number; order: number; opacity: number }) {
    const picture = useMemo(() => { const ctx = measuring(); return ctx && wordsPicture(mark, ctx); }, [mark]);
    return picture && <Words mark={mark} picture={picture} y={y} order={order} opacity={opacity} />;
}

function Words({ mark, picture, y, order, opacity }: { mark: WordsMark; picture: ReturnType<typeof wordsPicture>; y: number; order: number; opacity: number }) {
    const { width, height, letter, at, size } = picture;
    const { words } = mark.text;
    const geometry = useShapeGeometry(['plane', size.width, size.depth]);
    const texture = useCanvasTexture(width, height, (ctx) => paintWords(ctx, words, letter), `${words}¦${letter}`);
    const material = useMemo(() => {
        const made = new MeshBasicMaterial({ map: texture, transparent: true, opacity, side: DoubleSide, depthWrite: false, toneMapped: false });
        const [red, green, blue] = toneOf(mark.colour);
        made.color.setRGB(red, green, blue);
        return made;
    }, [texture, opacity, mark.colour]);
    useEffect(() => () => material.dispose(), [material]);
    return <mesh geometry={geometry} material={material} position={[at.x, y, at.z]} rotation-x={-Math.PI / 2} renderOrder={order} />;
}
