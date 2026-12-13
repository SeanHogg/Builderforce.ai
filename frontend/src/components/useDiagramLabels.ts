import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { DiagramLabels } from '@seanhogg/builderforce-brain-ui/diagrams';

/** The diagram cards' copy from the `common` catalog — the web's side of brain-ui's `DiagramLabels`. */
export function useDiagramLabels(): DiagramLabels {
  const t = useTranslations('common');
  return useMemo(
    () => ({
      showSource: t('diagramShowSource'),
      hideSource: t('diagramHideSource'),
      copy: t('diagramCopy'),
      copied: t('diagramCopied'),
      copyFailed: t('diagramCopyFailed'),
      rendering: t('renderingDiagram'),
      kindDiagram: t('diagramKind'),
      kindChart: t('diagramKindChart'),
      kindChart3d: t('diagramKindChart3d'),
      dragToRotate: t('diagramDragToRotate'),
      noWebgl: t('diagramNoWebgl'),
      renderFailed: t('diagramRenderFailed'),
      invalidDiagram: t('diagramInvalid'),
    }),
    [t],
  );
}
