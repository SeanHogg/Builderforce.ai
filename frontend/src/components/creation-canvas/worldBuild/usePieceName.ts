/*
 * No `'use client'`: a hook, imported only from inside the canvas's and the World page's client boundaries.
 */
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { DECORATION_KINDS } from '@builderforce/creation-canvas-contract';
import type { BuildPiece } from '@builderforce/knowledge-graph-view';
import { useBuildState } from './worldBuildStore';

/** What a person may come across on the island besides what they put down. Its pieces are named by their kind first (`pine:12`). */
const NAMED = [...DECORATION_KINDS, 'palm', 'rocks', 'parasol', 'boat', 'pier'] as const;
type PieceName = (typeof NAMED)[number];
const nameOf = (kind: string): PieceName | 'other' => ((NAMED as readonly string[]).includes(kind) ? (kind as PieceName) : 'other');

/**
 * What a piece of the landscape is called, the same wherever it is named: its kind, and which one of them it is in the World's own list
 * (`movables`). One the list does not have is its kind alone.
 */
export function usePieceName(): (piece: BuildPiece, kind: string) => string {
  const t = useTranslations('creationCanvas.worldBuild');
  const { movables } = useBuildState();
  const numbers = useMemo(() => {
    const counts = new Map<string, number>(), found = new Map<string, number>();
    for (const { carry, name } of movables) {
      if (carry.kind !== 'piece') continue;
      const kind = nameOf(name), n = (counts.get(kind) ?? 0) + 1;
      counts.set(kind, n);
      found.set(`${carry.piece.part}/${carry.piece.id}`, n);
    }
    return found;
  }, [movables]);
  return ({ part, id }, kind) => {
    const name = t(`piece.${nameOf(kind)}`), n = numbers.get(`${part}/${id}`);
    return n === undefined ? name : t('pieceNumber', { name, n });
  };
}
