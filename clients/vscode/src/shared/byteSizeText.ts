/**
 * A byte count in the editor's language: the number and unit come from the shared byte rule
 * (`byteSize` in @builderforce/format-bytes) and the unit word from `vscode.l10n`, so French reads Ko/Mo.
 * The one place the extension words a byte size; the literal strings keep l10n extraction working.
 */

import * as vscode from "vscode";
import { byteSize, type ByteSizeUnit } from "@builderforce/format-bytes";

const UNIT_TEXT: Record<ByteSizeUnit, (value: string) => string> = {
  B: (value) => vscode.l10n.t("{0} B", value),
  KB: (value) => vscode.l10n.t("{0} KB", value),
  MB: (value) => vscode.l10n.t("{0} MB", value),
  GB: (value) => vscode.l10n.t("{0} GB", value),
  TB: (value) => vscode.l10n.t("{0} TB", value),
};

export function byteSizeText(bytes: number): string {
  const { value, unit } = byteSize(bytes);
  return UNIT_TEXT[unit](value);
}
