import type { RenderPeerFace } from '@builderforce/stage3d';
import { AvatarFace } from '@/components/Avatar';

/** The app's own Avatar beside a peer's name plate in the room. */
export const renderPeerFace: RenderPeerFace = ({ name, avatarUrl, color, size }) => (
  <AvatarFace name={name} imageUrl={avatarUrl ?? null} color={color} active size={size} />
);
