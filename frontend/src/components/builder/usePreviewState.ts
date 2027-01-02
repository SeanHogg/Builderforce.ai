// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useState, type Dispatch, type SetStateAction } from 'react';
import type { ApplicationPreviewPhase } from '@/lib/runTarget/previewService';
import type { RunStep } from '@/lib/runTarget/runProgress';

/**
 * Where the preview is in its life:
 * - `idle`     nothing is running: not started yet, nothing to run, or stopped (`stopped` tells which)
 * - `starting` a run is in flight (see {@link RunStep})
 * - `live`     a preview URL is being served
 * - `failed`   the last run failed; the terminal and the Problems tab say why
 * - `blocked`  the run was refused because the last checks or an agent build failed and the gate is on
 */
export type RunPhase = 'idle' | 'starting' | 'live' | 'failed' | 'blocked';
export type PreviewPhase = RunPhase | 'noWebPreview';

/** What the preview shows, as its two writers set it: the run (`useWorkspaceRun`) and the app's session (`useWorkspaceApplication`). */
export interface PreviewSetters {
  setPhase: Dispatch<SetStateAction<RunPhase>>;
  setStep: Dispatch<SetStateAction<RunStep | null>>;
  setPreviewUrl: Dispatch<SetStateAction<string | undefined>>;
  setManifestPreview: Dispatch<SetStateAction<ApplicationPreviewPhase | null>>;
  setHasAgents: Dispatch<SetStateAction<boolean>>;
}

/** The state of one workspace's preview. */
export function usePreviewState() {
  const [phase, setPhase] = useState<RunPhase>('idle');
  const [step, setStep] = useState<RunStep | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>();
  const [manifestPreview, setManifestPreview] = useState<ApplicationPreviewPhase | null>(null);
  const [hasAgents, setHasAgents] = useState(false);
  const [ran, setRan] = useState(false);
  if (phase !== 'idle' && !ran) setRan(true);
  /** It ran and was stopped: nothing starts it by itself until its files change. */
  const stopped = ran && phase === 'idle';
  return { stopped, phase, step, previewUrl, manifestPreview, hasAgents, setPhase, setStep, setPreviewUrl, setManifestPreview, setHasAgents };
}
