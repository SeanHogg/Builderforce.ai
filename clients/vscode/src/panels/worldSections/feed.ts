import * as vscode from "vscode";
import { reportExtensionError } from "../../diagnostics/errorReporter";
import { messageOf } from "../../shared/messageOf";
import type { WorldPanelLink, WorldPanelMessage, WorldPanelPart } from "../worldPanelPart";
import {
  WORLD_ROW_OPEN, WORLD_SECTIONS_ACT, WORLD_SECTIONS_EXPAND, WORLD_SECTIONS_FRAME, WORLD_SECTIONS_WATCH, isWorldSectionGroup,
  type WorldSection, type WorldSectionGroupId, type WorldSectionRow, type WorldSectionsFrame,
} from "./protocol";
import { rowActions } from "./rowActions";
import { rowMark } from "./rowMark";

/** One list: an existing tree provider shown under a header. The provider's own elements are handed to every command. Without a provider it is a header alone. */
export interface SectionSource {
  /** Unique within its group. */
  readonly id: string;
  readonly label: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each section owns its own element type
  readonly provider?: vscode.TreeDataProvider<any>;
  /** What repaints a header that has no provider. */
  readonly changed?: vscode.Event<unknown>;
  /** Starts closed: its rows are not read until it is opened. */
  readonly collapsed?: boolean;
  /** The header's commands, offered while `when` holds. */
  readonly actions?: readonly { readonly command: string; readonly when?: () => boolean }[];
  /** Shown in place of the rows when the provider returns none. */
  readonly empty?: { readonly label: string; readonly command?: string };
  /** Read after the rows, so it can summarize them. */
  readonly describe?: () => string | undefined;
  /** Absent ⇒ always shown. */
  readonly available?: () => boolean;
}

export interface SectionGroup {
  readonly id: WorldSectionGroupId;
  readonly sections: readonly SectionSource[];
  /** How many things here wait on the person, as of the last read. */
  readonly count?: () => number;
  /** Told when the group comes on screen and leaves it: its owner's live work runs only in between. */
  readonly onWatched?: (watched: boolean) => void;
}

/** Changes that arrive together repaint once. */
export const SECTIONS_REPAINT_MS = 60;
/** How long a group's first lists wait for the others before they are drawn without them. */
export const SECTIONS_GRACE_MS = 150;
/** Rows drawn per list before "Show more". */
export const SECTION_PAGE = 200;

type ListSource = SectionSource & { readonly provider: NonNullable<SectionSource["provider"]> };

interface Target {
  run: () => unknown;
  actions: ReadonlyMap<string, () => unknown>;
}

/** One list being read: where it stands, what it draws, and the targets this pass collects. */
interface ListRead {
  readonly group: WorldSectionGroupId;
  readonly source: ListSource;
  readonly targets: Map<string, Target>;
}

const text = (value: string | vscode.MarkdownString | undefined): string | undefined =>
  typeof value === "string" ? value : value?.value.replace(/\*\*/g, "");
const nameOf = (item: vscode.TreeItem): string => (typeof item.label === "string" ? item.label : item.label?.label ?? "");

/**
 * Draws the section groups into one World panel. A group is read only while the panel shows it; a provider's change repaints
 * it once. Row ids are stable across repaints, and an action runs only when the host itself put it on that row.
 */
export class WorldSectionsFeed implements WorldPanelPart {
  private readonly groups: ReadonlyMap<WorldSectionGroupId, SectionGroup>;
  private readonly watched = new Set<WorldSectionGroupId>();
  private readonly timers = new Map<WorldSectionGroupId, ReturnType<typeof setTimeout>>();
  private readonly passes = new Map<WorldSectionGroupId, number>();
  private readonly targets = new Map<WorldSectionGroupId, Map<string, Target>>();
  /** What each group on screen shows now. */
  private readonly drawn = new Map<WorldSectionGroupId, readonly WorldSection[]>();
  /** What the person opened or closed; anything else keeps its own default. */
  private readonly toggled = new Map<string, boolean>();
  private readonly limits = new Map<string, number>();
  private readonly subs: vscode.Disposable[] = [];
  private visible = true;
  private disposed = false;

  constructor(
    groups: readonly SectionGroup[],
    private readonly titleOf: (command: string) => string,
    private readonly link: Pick<WorldPanelLink, "post">,
    /** After a group's rows were read: its counts are current. */
    private readonly onRead: () => void = () => undefined,
  ) {
    this.groups = new Map(groups.map((group) => [group.id, group]));
    for (const group of groups) for (const { provider, changed } of group.sections) {
      const sub = (provider?.onDidChangeTreeData ?? changed)?.(() => this.schedule(group.id));
      if (sub) this.subs.push(sub);
    }
  }

  async handle(msg: WorldPanelMessage): Promise<boolean> {
    if (msg.type !== WORLD_SECTIONS_WATCH && msg.type !== WORLD_SECTIONS_EXPAND && msg.type !== WORLD_SECTIONS_ACT) return false;
    if (!isWorldSectionGroup(msg.group)) return true;
    const group = msg.group;
    if (msg.type === WORLD_SECTIONS_WATCH) this.watch(group, msg.on === true);
    else if (typeof msg.row !== "string") return true;
    else if (msg.type === WORLD_SECTIONS_EXPAND) {
      this.toggled.set(msg.row, msg.open === true);
      await this.paint(group);
    } else await this.act(group, msg.row, msg.action);
    return true;
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    for (const id of this.watched) {
      this.groups.get(id)?.onWatched?.(visible);
      if (visible) this.schedule(id);
    }
  }

  dispose(): void {
    if (this.visible) for (const id of this.watched) this.groups.get(id)?.onWatched?.(false);
    this.disposed = true;
    this.watched.clear();
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    for (const sub of this.subs) sub.dispose();
    this.targets.clear();
  }

  private watch(id: WorldSectionGroupId, on: boolean): void {
    if (on !== this.watched.has(id)) {
      if (on) this.watched.add(id);
      else {
        this.watched.delete(id);
        this.drawn.delete(id);
      }
      if (this.visible) this.groups.get(id)?.onWatched?.(on);
    }
    if (on) this.schedule(id);
  }

  private schedule(id: WorldSectionGroupId): void {
    if (this.disposed || !this.visible || !this.watched.has(id) || this.timers.has(id)) return;
    this.timers.set(id, setTimeout(() => {
      this.timers.delete(id);
      void this.paint(id);
    }, SECTIONS_REPAINT_MS));
  }

  private async act(group: WorldSectionGroupId, row: string, action: unknown): Promise<void> {
    const target = this.targets.get(group)?.get(row);
    if (!target) return;
    if (action === WORLD_ROW_OPEN) await target.run();
    else if (typeof action === "string") await target.actions.get(action)?.();
  }

  private async paint(id: WorldSectionGroupId): Promise<void> {
    const group = this.groups.get(id);
    if (!group) return;
    const pass = (this.passes.get(id) ?? 0) + 1;
    this.passes.set(id, pass);
    const targets = new Map<string, Target>();
    const sources = group.sections.filter((section) => section.available?.() ?? true);
    const read = new Map<SectionSource, WorldSection>();
    const post = (): void => {
      // A newer read started, or the panel went away: this one is stale.
      if (this.disposed || this.passes.get(id) !== pass) return;
      const whole = read.size === sources.length;
      // Rows still drawn from the last read keep their actions until their own list is in.
      this.targets.set(id, whole ? targets : new Map([...(this.targets.get(id) ?? []), ...targets]));
      const last = this.drawn.get(id);
      const sections = sources.map((source) => read.get(source) ?? this.pending(id, source, targets, last));
      this.drawn.set(id, sections);
      this.link.post({ type: WORLD_SECTIONS_FRAME, group: id, count: group.count?.() ?? 0, sections } satisfies WorldSectionsFrame & { type: string });
      if (whole) this.onRead();
    };
    // Lists that answer together are posted together; once one is slow, the others stop waiting for it.
    let late = false;
    const grace = setTimeout(() => { late = true; post(); }, SECTIONS_GRACE_MS);
    await Promise.all(sources.map(async (source) => {
      read.set(source, await this.section(id, source, targets));
      if (late && read.size < sources.length) post();
    }));
    clearTimeout(grace);
    post();
  }

  /** A list whose read is not back yet: as it was last drawn, or its header over a loading line. */
  private pending(group: WorldSectionGroupId, source: SectionSource, targets: Map<string, Target>, last: readonly WorldSection[] | undefined): WorldSection {
    const head = this.head(group, source, targets);
    return last?.find((section) => section.id === head.id && section.open === head.open) ?? { ...head, rows: [], loading: true };
  }

  /** A section's header, its commands entered in `targets`. */
  private head(group: WorldSectionGroupId, source: SectionSource, targets: Map<string, Target>): Omit<WorldSection, "rows"> {
    const id = `${group}/${source.id}`;
    const open = source.provider && (this.toggled.get(id) ?? !source.collapsed);
    const commands = (source.actions ?? []).filter(({ when }) => when?.() ?? true).map(({ command }) => command);
    targets.set(id, { run: () => undefined, actions: new Map(commands.map((command) => [command, () => vscode.commands.executeCommand(command)])) });
    return { id, label: source.label, ...(open !== undefined ? { open } : {}), actions: this.labelled(commands) };
  }

  private async section(group: WorldSectionGroupId, source: SectionSource, targets: Map<string, Target>): Promise<WorldSection> {
    const head = this.head(group, source, targets);
    const { provider } = source;
    const rows = provider && head.open ? await this.rows({ group, source: { ...source, provider }, targets }, head.id, undefined) : [];
    const detail = source.describe?.();
    return { ...head, ...(detail ? { detail } : {}), rows };
  }

  private async rows(read: ListRead, parent: string, element: unknown): Promise<WorldSectionRow[]> {
    const { group, source, targets } = read;
    try {
      const children: unknown[] = (await source.provider.getChildren(element)) ?? [];
      if (children.length === 0 && element === undefined && source.empty) {
        const { label, command } = source.empty;
        return [this.note(`${parent}/empty`, label, command ? () => vscode.commands.executeCommand(command) : undefined, targets)];
      }
      const limit = this.limits.get(parent) ?? SECTION_PAGE;
      const seen = new Map<string, number>();
      const items = await Promise.all(children.slice(0, limit).map(async (child) => ({ child, item: await source.provider.getTreeItem(child) })));
      const rows = await Promise.all(items.map(({ child, item }) => {
        const own = item.id ?? nameOf(item);
        const nth = seen.get(own) ?? 0;
        seen.set(own, nth + 1);
        return this.row(read, `${parent}/${own}${nth ? `#${nth}` : ""}`, child, item);
      }));
      const hidden = children.length - rows.length;
      if (hidden > 0) rows.push(this.note(`${parent}/more`, vscode.l10n.t("Show {0} more", hidden), () => {
        this.limits.set(parent, limit + SECTION_PAGE);
        return this.paint(group);
      }, targets));
      return rows;
    } catch (error) {
      void reportExtensionError(error, { operation: `world:section:${source.id}` });
      return [this.note(`${parent}/error`, vscode.l10n.t("This list could not be loaded: {0}", messageOf(error)), undefined, targets)];
    }
  }

  private async row(read: ListRead, id: string, element: unknown, item: vscode.TreeItem): Promise<WorldSectionRow> {
    const { command, contextValue, description, collapsibleState } = item;
    const actions = rowActions(contextValue);
    read.targets.set(id, {
      run: () => command && vscode.commands.executeCommand(command.command, ...(command.arguments ?? [])),
      actions: new Map(actions.map((name) => [name, () => vscode.commands.executeCommand(name, element)])),
    });
    const parent = collapsibleState !== undefined && collapsibleState !== vscode.TreeItemCollapsibleState.None;
    const open = this.toggled.get(id) ?? collapsibleState === vscode.TreeItemCollapsibleState.Expanded;
    const tooltip = text(item.tooltip);
    const mark = rowMark(item.iconPath);
    return {
      id, label: nameOf(item), actions: this.labelled(actions),
      ...(mark ? { mark } : {}),
      ...(typeof description === "string" && description ? { detail: description } : {}),
      ...(tooltip ? { tooltip } : {}),
      ...(command ? { opens: true } : {}),
      ...(parent ? { open, rows: open ? await this.rows(read, id, element) : [] } : {}),
    };
  }

  /** A line the feed itself writes: an empty list, a failed one, "Show more". */
  private note(id: string, label: string, run: (() => unknown) | undefined, targets: Map<string, Target>): WorldSectionRow {
    if (run) targets.set(id, { run, actions: new Map() });
    return { id, label, actions: [], ...(run ? { opens: true } : {}) };
  }

  private labelled(commands: readonly string[]) {
    return commands.map((id) => ({ id, label: this.titleOf(id) }));
  }
}
