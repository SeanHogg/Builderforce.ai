import { expect, it, vi } from "vitest";
import type * as vscode from "vscode";
import { pickWorldWorkspace } from "../panels/pickWorldWorkspace";
import { getSelectedProject, initProjectState, setSelectedProject } from "./projectState";
import { getProjectNames, invalidateProjectNames } from "./projectNames";

const list = vi.hoisted(() => vi.fn());
vi.mock("../bfApi", () => ({ listProjects: list }));
vi.mock("vscode", () => ({ EventEmitter: class { event = vi.fn(); fire = vi.fn(); } }));

it("regression: ignore legacy automatic picks and restore explicit projects only in their workspace", () => {
  const storage = new Map<string, unknown>([["builderforce.selectedProject", { id: 1, name: "First" }]]);
  const mem = {
    get: (key: string) => storage.get(key),
    update: async (key: string, value: unknown) => { storage.set(key, value); },
    keys: () => [...storage.keys()],
  } as vscode.Memento;
  let workspace = 7;
  initProjectState(mem, () => workspace);
  expect(getSelectedProject()).toBeUndefined();
  const chosen = { id: 19, name: "Chosen" };
  setSelectedProject(chosen);
  expect(getSelectedProject()).toEqual(chosen);
  workspace = 8;
  expect(getSelectedProject()).toBeUndefined();
  setSelectedProject(undefined);
  workspace = 7;
  expect(getSelectedProject()).toBeUndefined();
});

it("regression: a late project list cannot refill a switched workspace's cache", async () => {
  const secrets = {} as vscode.SecretStorage;
  let finish!: (rows: { id: number; name: string }[]) => void;
  list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const old = getProjectNames(secrets);
  invalidateProjectNames();
  list.mockResolvedValueOnce([{ id: 9, name: "New" }]);
  expect((await getProjectNames(secrets)).get(9)).toBe("New");
  finish([{ id: 1, name: "Old" }]);
  expect((await old).size).toBe(0);
  expect([...(await getProjectNames(secrets)).keys()]).toEqual([9]);
});

it("regression: the workspace picker resumes the board only with an explicitly chosen project", async () => {
  const previous = { kind: "board", project: { id: 1, name: "Old" } } as const;
  const resume = vi.fn();
  await pickWorldWorkspace(previous, { pickWorkspace: async () => undefined }, resume);
  expect(resume).not.toHaveBeenCalled();
  const project = { id: 9, name: "New" };
  await pickWorldWorkspace(previous, { pickWorkspace: async () => project }, resume);
  expect(resume).toHaveBeenCalledWith({ kind: "board", project });
});
