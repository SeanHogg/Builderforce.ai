import { ValidationError } from '../../domain/shared/errors';
import { parseJsonObject, parseJsonOr } from '../../domain/shared/json';
import { createBuiltinArgumentParser, describeArgumentError, type BuiltinToolArgIssue } from '@builderforce/agent-tools/builtin';

/** A built-in tool call whose arguments do not satisfy the tool's declared input schema (HTTP 400). */
export class BuiltinToolArgError extends ValidationError {
  readonly code = 'invalid_tool_arguments';
  constructor(
    readonly tool: string,
    readonly missing: readonly string[],
    readonly invalid: readonly BuiltinToolArgIssue[],
  ) {
    super(describeArgumentError(tool, missing, invalid));
    this.name = 'BuiltinToolArgError';
  }
}

export const prepareBuiltinToolArgs = createBuiltinArgumentParser({
  parseJsonObject, parseJsonOr,
  invalidArguments: (tool, missing, invalid) => new BuiltinToolArgError(tool, missing, invalid),
});
