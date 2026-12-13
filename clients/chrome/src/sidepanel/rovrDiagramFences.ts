import { DIAGRAM_FENCES, diagramLabelsFrom, withDiagramLabels, type DiagramLabels, type FenceRenderers } from '@seanhogg/builderforce-brain-ui/diagrams';
import catalogs from 'virtual:rovr-diagram-catalogs';
import { uiCatalogLocale } from '../i18n/t';

/** Each diagram label's key in the web `common` catalog (the one source of its copy, all five locales). */
const CATALOG_KEY: Record<keyof DiagramLabels, string> = {
  showSource: 'diagramShowSource',
  hideSource: 'diagramHideSource',
  copy: 'diagramCopy',
  copied: 'diagramCopied',
  copyFailed: 'diagramCopyFailed',
  rendering: 'renderingDiagram',
  kindDiagram: 'diagramKind',
  kindChart: 'diagramKindChart',
  kindChart3d: 'diagramKindChart3d',
  dragToRotate: 'diagramDragToRotate',
  noWebgl: 'diagramNoWebgl',
  renderFailed: 'diagramRenderFailed',
  invalidDiagram: 'diagramInvalid',
};

/**
 * Rovr's rich fences (mermaid / chart / chart3d) with the panel's locale bound in, English where the catalog has no
 * entry. mermaid and three load lazily, only when a reply carries such a block (brain-ui `/diagrams` loaders).
 */
export function rovrDiagramFences(locale: 'en' | 'de' | 'es' | 'fr' | 'zh' = uiCatalogLocale()): FenceRenderers {
  const catalog = catalogs[locale] ?? {};
  return withDiagramLabels(DIAGRAM_FENCES, diagramLabelsFrom((field) => catalog[CATALOG_KEY[field]] || undefined));
}
