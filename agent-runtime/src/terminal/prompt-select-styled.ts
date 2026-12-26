import { multiselect, select } from "@clack/prompts";
import { stylePromptHint, stylePromptMessage } from "./prompt-style.js";

function styleChoicePrompt<P extends { message: string; options: readonly { hint?: string }[] }>(
  params: P,
): P {
  return {
    ...params,
    message: stylePromptMessage(params.message),
    options: params.options.map((opt) =>
      opt.hint === undefined ? opt : { ...opt, hint: stylePromptHint(opt.hint) },
    ),
  };
}

export function selectStyled<T>(params: Parameters<typeof select<T>>[0]) {
  return select<T>(styleChoicePrompt(params));
}

export function multiselectStyled<T>(params: Parameters<typeof multiselect<T>>[0]) {
  return multiselect<T>(styleChoicePrompt(params));
}
