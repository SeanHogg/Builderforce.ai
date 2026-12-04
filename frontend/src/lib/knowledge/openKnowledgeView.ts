/**
 * THE one way the web opens the knowledge visualizer on a ViewSpec (code-dossier §7): the
 * chat card's "Show in visualizer" and `/explain` both call this. No visuals here: it only
 * resolves the deep link (`knowledgeViewHref`) and hands it to the host's navigator.
 */
import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import type { ViewSpec } from '@builderforce/agent-tools/knowledge';
import { knowledgeViewHref } from './knowledgeChipRoute';

/** Navigates to the project's knowledge surface drawing `spec`. False when there is no project to open it on. */
export function openKnowledgeView(spec: ViewSpec, projectId: number | null, navigate: (href: string) => void): boolean {
  if (projectId == null) return false;
  navigate(knowledgeViewHref(projectId, spec));
  return true;
}

/** `openKnowledgeView` bound to the router and the project; the value to pass as a card's / command's `openView`. */
export function useOpenKnowledgeView(projectId: number | null): (spec: ViewSpec) => boolean {
  const router = useRouter();
  return useCallback((spec) => openKnowledgeView(spec, projectId, (href) => router.push(href)), [projectId, router]);
}
