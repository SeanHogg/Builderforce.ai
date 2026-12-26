import { expect, it, vi } from "vitest";

const { multiselectMock } = vi.hoisted(() => ({ multiselectMock: vi.fn() }));

vi.mock("@clack/prompts", () => ({
  select: vi.fn(),
  multiselect: multiselectMock,
}));

vi.mock("./prompt-style.js", () => ({
  stylePromptMessage: (value: string) => `msg:${value}`,
  stylePromptHint: (value: string) => `hint:${value}`,
}));

import { multiselectStyled } from "./prompt-select-styled.js";

it("multiselectStyled styles the message and hints and keeps the other params", () => {
  const expected = Symbol("selected");
  multiselectMock.mockReturnValue(expected);

  const result = multiselectStyled({
    message: "Pick scopes",
    options: [
      { value: "state", label: "State", hint: "~/.builderforce" },
      { value: "app", label: "App" },
    ],
    initialValues: ["state"],
  });

  expect(result).toBe(expected);
  expect(multiselectMock).toHaveBeenCalledWith({
    message: "msg:Pick scopes",
    options: [
      { value: "state", label: "State", hint: "hint:~/.builderforce" },
      { value: "app", label: "App" },
    ],
    initialValues: ["state"],
  });
});
