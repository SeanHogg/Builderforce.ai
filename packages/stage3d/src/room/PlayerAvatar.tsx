import { useMemo } from 'react';
import { Color } from 'three';
import { AVATAR_BODY } from './avatarBody';
import { useFaceTexture } from './useFaceTexture';

/**
 * AvatarFigure — the blocky third-person walker figure, built from a handful
 * of boxes centered on the group origin, total height ~2.0 units to match the
 * walker's Rapier `CapsuleCollider` (half-height 0.6 + radius 0.4). Ported
 * from hired.video's `world-3d/PlayerAvatar.tsx`, and — as there — shared by
 * the local walker and every remote person (`PeerAvatar`).
 *
 * ── A FACE, WHEN THE PERSON HAS ONE ──────────────────────────────────────────
 * Given `faceUrl`, the front of the head wears that person's profile picture in
 * place of the two eyes, so a colleague in the room is recognisably them rather
 * than a colour. Unlit (`meshBasicMaterial`, no tone mapping): a face is for
 * recognising, and the room's side-lighting would put half the table's faces in
 * shadow. Until the picture loads — or if it never can — the eyes stay.
 *
 * Presentational only — the caller owns the group's position and rotation.
 */

interface AvatarFigureProps {
  color: string;
  /** The person's profile picture, drawn as the face. Absent draws the eyes. */
  faceUrl?: string | null;
}

/** The head is a 0.55 cube; the face sits just proud of its front (-Z) side. */
const FACE_SIZE = 0.5;
const FACE_Z = -0.281;

export function AvatarFigure({ color, faceUrl }: AvatarFigureProps) {
  const headColor = useMemo(() => {
    const c = new Color(color);
    c.offsetHSL(0, 0, 0.12);
    return `#${c.getHexString()}`;
  }, [color]);
  const face = useFaceTexture(faceUrl);

  return (
    <group>
      {AVATAR_BODY.map(({ part, at, size }, index) => face && part === 'eye' ? null : (
        <mesh key={index} position={at} castShadow={part !== 'eye'}>
          <boxGeometry args={size} /><meshStandardMaterial color={part === 'head' ? headColor : part === 'eye' ? '#1f2937' : color} />
        </mesh>
      ))}
      {face && <mesh position={[0, AVATAR_BODY[0]!.at[1], FACE_Z]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[FACE_SIZE, FACE_SIZE]} /><meshBasicMaterial map={face} toneMapped={false} />
      </mesh>}
    </group>
  );
}
