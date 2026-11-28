import { useMemo, useRef, type CSSProperties } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { DoubleSide, SphereGeometry, type Group, type MeshStandardMaterial } from 'three';
import {
  EVERMIND_REGION_KEYS,
  REGION_HUE_VAR,
  type EvermindRegionKey,
  evermindRegionSignals,
  recentForRegion,
  type EvermindRegionSignal,
} from '@/lib/evermindRegions';
import type { ProjectEvermindContributions } from '@/lib/projectEvermindTypes';
import {
  BRAIN_CENTRES,
  BRAINSTEM,
  CEREBELLUM,
  HEMISPHERE,
  MAX_MEMORY_DOTS,
  PATHWAY_HUB,
  cortexMemorySpot,
  gyrusRipple,
  hippocampalMemorySpot,
} from './evermindBrainAnatomy';
import { useTheme } from '@/lib/useTheme';
import styles from './evermindBrain.module.css';

/**
 * Brain scene shared by Studio and the room. It draws the same anatomy, signals,
 * and contributions inside either host's existing React Three Fiber context.
 */
export interface EvermindBrainSceneProps {
  data: ProjectEvermindContributions | null;
  names: Record<EvermindRegionKey, string>;
  inspection?: {
    selectedRegion: EvermindRegionKey | null;
    onSelectRegion: (key: EvermindRegionKey) => void;
    recall: { matchIds: ReadonlySet<number>; primaryId: number | null } | null;
  };
}

type Hues = Record<EvermindRegionKey | 'core' | 'tissue', string>;

/**
 * Every colour is the theme's own token. The brain only ever renders in the browser
 * (the room is `ssr: false`) under the app shell, which declares them all; a token
 * that somehow reads empty falls back to the neutral tissue token rather than to a
 * literal that would look the same in both themes.
 */
function readHues(): Hues {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  const tissue = read('--text-muted') || 'gray';
  const hue = (name: string) => read(name) || tissue;
  const regions = Object.fromEntries(EVERMIND_REGION_KEYS.map((key) => [key, hue(REGION_HUE_VAR[key])])) as Record<EvermindRegionKey, string>;
  return { ...regions, core: hue('--ev-core'), tissue };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A unit sphere folded into gyri — built once, shared by both hemispheres. */
function useCortexGeometry(): SphereGeometry {
  return useMemo(() => {
    const geometry = new SphereGeometry(1, 72, 48);
    const position = geometry.attributes.position!;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const lift = 1 + gyrusRipple(x, y, z);
      position.setXYZ(i, x * lift, y * lift, z * lift);
    }
    geometry.computeVertexNormals();
    return geometry;
  }, []);
}

const glowOf = (signal: EvermindRegionSignal) => 0.2 + signal.charge * 1.1;

export function EvermindBrainScene({ data, names, inspection }: EvermindBrainSceneProps) {
  const signals = useMemo(() => evermindRegionSignals(data), [data]);
  const recent = data?.recent;
  const recall = inspection?.recall;
  const fitted = useMemo(() => recentForRegion(recent ?? [], 'neocortex').slice(0, MAX_MEMORY_DOTS), [recent]);
  const taught = useMemo(() => recentForRegion(recent ?? [], 'hippocampus').slice(0, MAX_MEMORY_DOTS), [recent]);
  const { theme } = useTheme();
  // The theme is the re-read trigger: the hues live in the document, not in `theme`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hues = useMemo(() => readHues(), [theme]);
  const still = useMemo(() => prefersReducedMotion(), []);
  const animate = !still && (!inspection || (data?.seeded && data.mode === 'connected'));
  const cortex = useCortexGeometry();
  const sway = useRef<Group>(null);
  const memories = useRef<Group>(null);
  const materials = useRef(new Map<string, { material: MeshStandardMaterial; key: EvermindRegionKey; phase: number }>());

  useFrame(({ clock, invalidate }) => {
    if (!animate) return;
    const t = clock.getElapsedTime();
    // Sway, never spin: the brain turns enough to read as solid, never shows its back.
    if (sway.current) sway.current.rotation.y = Math.sin(t * 0.3) * 0.55;
    // Taught memories breathe with the hippocampus they are held in.
    if (memories.current) memories.current.position.y = Math.sin(t * 1.6) * 0.008;
    for (const { material, key, phase } of materials.current.values()) {
      const signal = signals[key];
      const pulse = signal.active ? 0.72 + 0.28 * Math.sin(t * 2.4 + phase) : 1;
      material.emissiveIntensity = glowOf(signal) * pulse;
    }
    invalidate();
  });

  const register = (id: string, key: EvermindRegionKey, phase: number) => (material: MeshStandardMaterial | null) => {
    if (material) materials.current.set(id, { material, key, phase });
    else materials.current.delete(id);
  };

  const cortexGlow = 0.08 + signals.neocortex.charge * 0.35;

  function memoryDot(id: number, region: 'neocortex' | 'hippocampus', position: [number, number, number]) {
    const matched = recall?.matchIds.has(id) ?? false;
    const primary = recall?.primaryId === id;
    const hue = primary ? hues.core : hues[region];
    const opacity = recall && !matched ? 0.18 : 1;
    return (
      <mesh key={id} position={position}>
        <sphereGeometry args={[matched ? 0.026 : 0.016, 10, 8]} />
        <meshStandardMaterial color={hue} emissive={hue} emissiveIntensity={matched ? 2 : 1.25}
          transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
      </mesh>
    );
  }

  return (
    <group ref={sway}>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * HEMISPHERE.offsetX, HEMISPHERE.centreY, 0]} scale={HEMISPHERE.radii}>
          <mesh geometry={cortex} castShadow>
            <meshStandardMaterial
              color={hues.neocortex}
              emissive={hues.neocortex}
              emissiveIntensity={cortexGlow}
              roughness={0.45}
              metalness={0.05}
              transparent
              opacity={0.24}
              depthWrite={false}
              side={DoubleSide}
            />
          </mesh>
          <mesh geometry={cortex}>
            <meshBasicMaterial color={hues.neocortex} wireframe transparent opacity={0.1} depthWrite={false} />
          </mesh>
        </group>
      ))}
      <mesh position={CEREBELLUM.position} scale={CEREBELLUM.radii} geometry={cortex}>
        <meshStandardMaterial color={hues.tissue} transparent opacity={0.35} roughness={0.6} depthWrite={false} />
      </mesh>
      <mesh position={BRAINSTEM.position} rotation={[0.25, 0, 0]}>
        <cylinderGeometry args={[BRAINSTEM.radiusTop, BRAINSTEM.radiusBottom, BRAINSTEM.height, 20]} />
        <meshStandardMaterial color={hues.tissue} emissive={hues.core} emissiveIntensity={0.25} roughness={0.5} />
      </mesh>

      {EVERMIND_REGION_KEYS.map((key, regionIndex) => {
        const centre = BRAIN_CENTRES[key];
        const selected = inspection?.selectedRegion === key;
        const dimmed = inspection?.selectedRegion != null && !selected;
        const labelStyle = { '--region-hue': `var(${REGION_HUE_VAR[key]})`, opacity: dimmed ? 0.4 : 1 } as CSSProperties;
        const label = <>{names[key]}{signals[key].count > 0 && <b className={styles.count}>{signals[key].count}</b>}</>;
        return (
          <group key={key}>
            {centre.parts.map((part, partIndex) => (
              <group key={partIndex}>
                <mesh position={part.position} scale={part.radii}>
                  <sphereGeometry args={[1, 24, 16]} />
                  <meshStandardMaterial
                    ref={register(`${key}:${partIndex}`, key, regionIndex * 0.9 + partIndex * 0.4)}
                    color={hues[key]}
                    emissive={hues[key]}
                    emissiveIntensity={glowOf(signals[key])}
                    roughness={0.35}
                    transparent={dimmed}
                    opacity={dimmed ? 0.4 : 1}
                  />
                </mesh>
                {key !== 'thalamus' && (
                  <Line points={[part.position, PATHWAY_HUB]} color={hues[key]} lineWidth={1} transparent opacity={0.3 + signals[key].charge * 0.4} />
                )}
              </group>
            ))}
            <Html position={centre.label} center {...(inspection ? {} : { distanceFactor: 7 })} zIndexRange={[5, 0]}>
              {inspection ? (
                <button type="button" className={`${styles.label} ${styles.control}`} style={labelStyle}
                  aria-pressed={selected} onClick={() => inspection.onSelectRegion(key)}>{label}</button>
              ) : <span className={styles.label} aria-hidden="true" style={labelStyle}>{label}</span>}
            </Html>
          </group>
        );
      })}

      <group>{fitted.map((entry, index) => memoryDot(entry.id, 'neocortex', cortexMemorySpot(index, fitted.length)))}</group>
      <group ref={memories}>
        {taught.map((entry, index) => memoryDot(entry.id, 'hippocampus', hippocampalMemorySpot(index)))}
      </group>
    </group>
  );
}
