/**
 * The ONE code surface's tones (`@builderforce/code-editor`) in the editor's own theme: the same `--vscode-*` variables
 * the rest of the Visualization panel reads, so a diff here is tinted exactly as the editor beside it tints one.
 */
import type { CodeTones } from '@builderforce/code-editor';

export const VSCODE_CODE_TONES: CodeTones = {
  text: 'var(--vscode-editor-foreground, currentColor)',
  muted: 'var(--vscode-descriptionForeground, currentColor)',
  accent: 'var(--vscode-focusBorder, currentColor)',
  partner: 'var(--vscode-editorWarning-foreground, currentColor)',
  string: 'var(--vscode-gitDecoration-addedResourceForeground, currentColor)',
  number: 'var(--vscode-charts-blue, currentColor)',
  panel: 'var(--vscode-editorWidget-background, rgba(128, 128, 128, 0.1))',
  bg: 'transparent',
  border: 'var(--vscode-editorWidget-border, rgba(128, 128, 128, 0.25))',
  diffAdded: 'var(--vscode-gitDecoration-addedResourceForeground, #81b88b)',
  diffRemoved: 'var(--vscode-gitDecoration-deletedResourceForeground, #c74e39)',
};
