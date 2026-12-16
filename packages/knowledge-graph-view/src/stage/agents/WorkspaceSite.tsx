import { createContext, useContext } from 'react';
import { Html } from '@react-three/drei';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import type { ThemeColors } from '../../scene/themeTokens';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { SHADOWED, useWorldMaterial } from '../world/worldMaterial';

export const WorkspaceSiteContext = createContext<{
    places: readonly AgentWorldRow[];
    openPlace: (id: string) => void;
} | null>(null);

type Triple = [number, number, number];

/** A lit, shadowed box (the world's shared material). */
function Block({ at, size, color }: { at: Triple; size: Triple; color: string }) {
    return <mesh position={at} material={useWorldMaterial(color)} {...SHADOWED}><boxGeometry args={size} /></mesh>;
}

/** A lit, shadowed icosahedron (the model plinth's drone, the gateway beacons). */
function Gem({ at, radius, color }: { at: Triple; radius: number; color: string }) {
    return <mesh position={at} material={useWorldMaterial(color)} {...SHADOWED}><icosahedronGeometry args={[radius, 0]} /></mesh>;
}

/** A lit pad a door stands on: it takes shadows, it casts none. */
function Pad({ color }: { color: string }) {
    return <mesh material={useWorldMaterial(color)} receiveShadow><cylinderGeometry args={[1.7, 1.9, .24, 16]} /></mesh>;
}

/** Physical landmarks share the camera, units and floor used by the crowd and the code districts. */
export function WorkspaceSite({ colors: c }: { colors: ThemeColors }) {
    const site = useContext(WorkspaceSiteContext);
    if (!site) return null;
    const objects = site.places.filter(row => row.id.startsWith('object:'));
    const doors = site.places.filter(row => !row.id.startsWith('object:') && !row.id.startsWith('dock:'));
    const columns = Math.max(2, Math.ceil(Math.sqrt(objects.length)));
    return <group scale={U}>
        <Block at={[0, .02, 0]} size={[8.6, .14, 6.4]} color={c.roomFloor} />
        <Block at={[-4.2, .55, 0]} size={[.16, 1, 6.4]} color={c.worldWall} />
        <Block at={[0, .55, -3.12]} size={[8.6, 1, .16]} color={c.worldWall} />
        <Block at={[2.5, .05, 3.12]} size={[3.6, .3, .16]} color={c.worldWall} />
        <Block at={[0, .34, -1.6]} size={[2.6, .55, 1.15]} color={c.hall} />
        <Block at={[0, .66, -1.6]} size={[2.8, .12, 1.3]} color={c.nodeTop} />
        {[-1, 0, 1].map(x => <group key={x} position={[x, 0, -2.62]}>
            <Block at={[0, .25, 0]} size={[.62, .46, .62]} color={c.roomFloor} />
            <Block at={[0, .6, -.23]} size={[.62, .55, .15]} color={c.worldAccent} />
        </group>)}
        {[-1, 1].map(side => <group key={side} position={[side * 5.2, 0, 2.5]}>
            <Block at={[0, .55, 0]} size={[.23, 1.1, .23]} color={c.worldWall} />
            <Gem at={[0, 1.4, 0]} radius={.83} color={c.nodeEntity} />
        </group>)}
        {objects.length > 0 && <Block at={[0, .04, -7]} size={[columns * 2.1 + 1, .18, Math.ceil(objects.length / columns) * 1.6 + 1]} color={c.district} />}
        {objects.map((row, i) => <group key={row.id} position={[(i % columns - (columns - 1) / 2) * 2.1, .2, -7 + (Math.floor(i / columns) - (Math.ceil(objects.length / columns) - 1) / 2) * 1.6]}>
            {row.landmark === 'site' ? <>
                <Block at={[0, .65, 0]} size={[1.75, 1.3, 1.25]} color={c.envelope} />
                <Block at={[0, .72, 0]} size={[1.78, .04, 1.28]} color={c.worldWall} />
                <Block at={[0, 1.33, 0]} size={[1.9, .14, 1.4]} color={c.catStyle} />
            </> : row.landmark === 'model' ? <Gem at={[0, .55, 0]} radius={.62} color={c.worldAccent} /> : <>
                <Block at={[0, 0, 0]} size={[1.8, .11, 1.1]} color={c.nodeTop} />
                <Block at={[0, .07, -.46]} size={[1.8, .05, .14]} color={c.worldAccent} />
            </>}
            <Html center position={[0, row.landmark === 'site' ? 1.75 : .75, 0]} zIndexRange={[4, 1]}><button className="aw-site-label" onClick={() => site.openPlace(row.id)}>{row.title}</button></Html>
        </group>)}
        {doors.map((row, i) => {
            const angle = (i / doors.length) * Math.PI * 2;
            return <group key={row.id} position={[Math.cos(angle) * 9, 0, Math.sin(angle) * 9]}>
                <Pad color={c.district} />
                <Block at={[0, .57, 0]} size={[1.45, .9, .9]} color={c.worldWall} />
                <Block at={[0, 1.08, 0]} size={[1.55, .12, 1]} color={c.worldAccent} />
                <Html center position={[0, 1.5, 0]} zIndexRange={[4, 1]}><button className="aw-site-label" onClick={() => site.openPlace(row.id)}>{row.title}</button></Html>
            </group>;
        })}
    </group>;
}
