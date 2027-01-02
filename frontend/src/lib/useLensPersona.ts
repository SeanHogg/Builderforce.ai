/**
 * useLensPersona — the client hook that resolves the signed-in user's primary
 * lens persona and exposes the view-shaping helpers (which lenses to highlight /
 * order). It loads /api/member-personas once, caches it, and degrades gracefully
 * to the 'ic' default so the UI never blocks on it.
 *
 * The persona is presentation emphasis ONLY. Every lens route/panel is still
 * gated by its capability via <RoleGate> — this hook decides ORDER + HIGHLIGHT,
 * never access.
 */

import { useEffect } from 'react';
import {
  PERSONA_LENSES, lensesFor, homeLensFor, isHighlighted,
  type Persona, type Lens,
} from './lensPersona';
import { memberPersonasApi } from './personaCadenceApi';
import { useSessionState } from './useSessionState';
import { getOrSetClientCached, readClientCached } from '@/infrastructure/http/readThrough';

export interface LensPersonaState {
  /** Loaded primary persona (defaults to 'ic' until resolved). */
  persona: Persona;
  /** The persona's ordered highlighted lens set. */
  lenses: Lens[];
  /** The persona's home (landing) lens. */
  homeLens: Lens;
  loading: boolean;
  /** True once a real persona has been loaded from the server (not the default). */
  loaded: boolean;
  /** Is this lens highlighted for the current persona? */
  highlights: (lens: Lens) => boolean;
  /** Sort comparator that pulls highlighted lenses to the front (stable otherwise). */
  order: (a: Lens, b: Lens) => number;
}

// Module-level cache so multiple mounts share one fetch per session.
const CACHE_KEY = 'lens-persona:primary';

async function loadPersona(): Promise<Persona> {
  return getOrSetClientCached(CACHE_KEY, () => memberPersonasApi.get()
    .then((r) => r.primary ?? 'ic')
    .catch(() => 'ic' as Persona));
}

/** The persona read for this session; null until it is. */
const held = (): Persona | null => readClientCached<Persona>(CACHE_KEY) ?? null;

export function useLensPersona(): LensPersonaState {
  const [read, setRead] = useSessionState(held);
  const persona = read ?? 'ic';
  const loaded = read !== null;

  useEffect(() => {
    let alive = true;
    void loadPersona().then((p) => { if (alive) setRead(() => p); });
    return () => { alive = false; };
  }, [setRead]);

  const highlighted = PERSONA_LENSES[persona] ?? [];
  const rank = (l: Lens) => {
    const i = highlighted.indexOf(l);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };

  return {
    persona,
    lenses: lensesFor(persona),
    homeLens: homeLensFor(persona),
    loading: !loaded,
    loaded,
    highlights: (lens) => isHighlighted(persona, lens),
    order: (a, b) => rank(a) - rank(b),
  };
}
