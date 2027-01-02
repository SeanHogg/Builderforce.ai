import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { fetchProjects } from '@/lib/api';
import type { Project } from '@/lib/types';
import { useViewerSession } from '@/lib/viewerSession';
import { scopeChangeEffect, type ScopeChangeEffect } from '@/lib/canvasScopePolicy';
import { readLocationProject, resolveProjectId, toProjectId } from '@/lib/projectScopeResolution';

/**
 * Global project scope — the second scoping axis, sibling to {@link useAuth}'s
 * tenant. Tenant is the workspace; project is an OPTIONAL drill-down inside it.
 *
 * `currentProjectId == null` is a first-class state meaning "all projects" (the
 * tenant-wide / portfolio rollup) — not "nothing selected". Surfaces that are
 * genuinely tenant-wide surfaces may ignore this; project-scoped surfaces
 * (Planning, Tasks, Ceremonies, Insights) read it so there is ONE project picker
 * (TenantProjectSwitcher) instead of a bespoke dropdown per surface.
 *
 * Source of truth: this context, persisted per-tenant in localStorage so the
 * choice survives navigation between tabs/sections (the way the tenant does).
 * A `?project=<id>` deep-link in the initial URL wins on load (so links into a
 * specific project's board still work), and `setProject` reflects the choice
 * back into `?project=` on the current path so URLs stay shareable.
 *
 * The ORDER between those sources is not decided here — it is
 * {@link resolveProjectId}, the one answer to "which project?" on every surface.
 *
 * A host that owns the selection itself (the VS Code editor's sidebar project)
 * mounts this with a {@link ProjectScopeHost}: the host's choice is then the
 * answer, a pick is handed back to the host instead of written to localStorage or
 * the URL, and the stale-selection cleanup stands down because the host — not this
 * page — decides what is selected.
 */
export interface ProjectScopeValue {
  /** All projects in the active tenant (loaded once, refreshable). */
  projects: Project[];
  loading: boolean;
  /** The drilled-into project, or null for the all-projects (portfolio) view. */
  currentProjectId: number | null;
  /** The resolved current project object, or null in the all-projects view. */
  currentProject: Project | null;
  /** The project a host has selected, named by the host: known before the list is read, and without it. */
  hostProject?: HostProject | null;
  /**
   * Select a project (or null for all projects). Persists + reflects to URL.
   *
   * `effect` is the resolved `scopeChangeEffect('project', …)` when the caller has
   * one — the switcher resolves it ONCE and applies the board/room halves itself,
   * so the workbench half applied here reads the same object. Omitted by callers
   * with no surface to consult (a create path, the stale-selection cleanup), which
   * resolve the project axis with no live room.
   */
  setProject: (id: number | null, effect?: ScopeChangeEffect) => void;
  /** Re-fetch the project list (e.g. after creating/deleting a project). */
  reload: () => void;
  /**
   * Adopt a just-created project: splice it into the list AND select it. Use
   * this from every create path instead of `reload()` + `setProject()` — the
   * optimistic splice is what stops the stale-selection cleanup from bouncing
   * the new id back to null while the refetch is still in flight.
   */
  adoptProject: (project: Project) => void;
}

export type HostProject = Pick<Project, 'id' | 'name'>;

/**
 * The port a host supplies when IT owns the project selection (the editor sidebar).
 * `projectId` is the host's current choice (null = all projects); `select` asks the
 * host to change it, and the new choice comes back through `projectId`.
 */
export interface ProjectScopeHost {
  projectId: number | null;
  project?: HostProject | null;
  select: (id: number | null) => void;
}

const ProjectScopeContext = createContext<ProjectScopeValue | null>(null);

const STORE = 'bf-project:';
/** Kept by earlier versions for no workspace at all. */
const NO_WORKSPACE = 'none';

/** The per-tenant persisted pick (client only). A project is a workspace's: with no workspace, none is remembered. */
function readStoredProject(tenantId: string | null): number | null {
  if (tenantId === null) return null;
  try {
    return toProjectId(localStorage.getItem(STORE + tenantId));
  } catch {
    return null;
  }
}

function storeProject(tenantId: string | null, id: number | null): void {
  if (tenantId === null) return;
  try {
    if (id == null) localStorage.removeItem(STORE + tenantId);
    else localStorage.setItem(STORE + tenantId, String(id));
  } catch {
    /* storage unavailable — context state still holds the choice */
  }
}

/** `read`: the workspace answered, so a project that is not in `rows` is not there. Not so before that, or where the read failed. */
const NO_LIST: { of: string | null; rows: Project[]; read: boolean } = { of: null, rows: [], read: false };

export function ProjectScopeProvider({ children, host }: { children: React.ReactNode; host?: ProjectScopeHost }) {
  const { hasTenant, tenantId } = useViewerSession();
  const router = useRouter();
  const pathname = usePathname();

  // Kept with the workspace it is the list of, so another's is never shown, nor taken for the one a pick is checked against.
  const [list, setList] = useState(NO_LIST);
  const { rows: projects, read: listRead } = hasTenant && list.of === tenantId ? list : NO_LIST;
  const [loading, setLoading] = useState(false);
  const hostSelect = host?.select;
  // What a workspace opens on: the URL deep-link, else its persisted choice. Derived, not synced, so the project is there in the
  // very render that the session is, and gone in the one that it ends. Not read when a host owns the selection.
  const readsOwn = hasTenant && !hostSelect;
  const opensOn = useMemo(
    () => (readsOwn ? resolveProjectId({ location: readLocationProject(), selected: readStoredProject(tenantId) }) : null),
    [readsOwn, tenantId],
  );
  // The pick made in THIS page, for the workspace it was made in; a host-owned selection outranks it in `currentProjectId`.
  const [picked, setPicked] = useState<{ tenantId: string | null; id: number | null } | null>(null);
  const own = picked && picked.tenantId === tenantId ? picked.id : opensOn;
  const currentProjectId = resolveProjectId({ host: host?.projectId, selected: readsOwn ? own : null });
  const hostProject = host?.project ?? null;

  // The newest request for the list: the answer of an earlier one, which may be another workspace's, is not shown.
  const newest = useRef(0);
  const reload = useCallback(() => {
    const asked = ++newest.current;
    if (!hasTenant) {
      setList(NO_LIST);
      setLoading(false);
      return;
    }
    const land = (rows: Project[], read = true) => { if (newest.current === asked) setList({ of: tenantId, rows, read }); };
    setLoading(true);
    fetchProjects()
      .then((rows) => land(rows))
      .catch(() => land([], false))
      .finally(() => { if (newest.current === asked) setLoading(false); });
  }, [hasTenant, tenantId]);

  // Load the project list whenever the active tenant changes (`reload` is a new one for each).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  useEffect(() => { storeProject(NO_WORKSPACE, null); }, []);

  // Adopt an explicit `?project=` deep-link when navigating between pages
  // (e.g. a "View workflows" / "Open Builder" button on a project). We only ever
  // ADOPT a param that is present — a plain navigation to a page without it
  // keeps the current selection rather than resetting to all-projects. Keyed on
  // pathname so it fires on cross-page navigation; same-page changes are driven
  // by setProject (router.replace below), which does not change the pathname.
  // A link opened signed out waits in the URL: it is adopted once there is a workspace.
  useEffect(() => {
    if (!readsOwn) return;
    const fromUrl = readLocationProject();
    if (fromUrl == null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPicked({ tenantId, id: fromUrl });
    storeProject(tenantId, fromUrl);
  }, [pathname, tenantId, readsOwn]);

  const setProject = useCallback(
    (id: number | null, effect: ScopeChangeEffect = scopeChangeEffect('project', false)) => {
      // The host owns the selection: hand the pick back and let its answer return
      // through `host.projectId`. Neither localStorage nor the URL is this page's to
      // write — in the editor a router navigation would reveal another panel.
      if (hostSelect) {
        hostSelect(id);
        return;
      }
      // With no workspace there is no project to pick, and a link's project stays in the URL.
      if (!hasTenant) return;
      setPicked({ tenantId, id });
      storeProject(tenantId, id);
      // The workbench half of the scope policy. `refetch` keeps the selected tab —
      // every other param survives and only `?project=` changes, so the docked page
      // re-reads in the new scope where it stood and the URL stays shareable. `reopen`
      // drops them: the page is reopened on the same destination with nothing carried
      // across. `keep` leaves the URL alone because the destination does not read
      // this axis.
      if (effect.workbench === 'keep' || typeof window === 'undefined') return;
      const params = effect.workbench === 'refetch' ? new URLSearchParams(window.location.search) : new URLSearchParams();
      if (id == null) params.delete('project');
      else params.set('project', String(id));
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [hasTenant, tenantId, router, pathname, hostSelect],
  );

  const adoptProject = useCallback(
    (project: Project) => {
      setList((was) => {
        const { rows, read } = was.of === tenantId ? was : NO_LIST;
        return { of: tenantId, rows: rows.some((p) => p.id === project.id) ? rows : [...rows, project], read };
      });
      setProject(project.id);
      reload();
    },
    [tenantId, setProject, reload],
  );

  // Drop a stale selection (e.g. project deleted or belongs to another tenant)
  // once the list has loaded, so we never scope to a non-existent project.
  // A host-owned selection is the host's to correct, never this page's.
  useEffect(() => {
    if (hostSelect) return;
    if (currentProjectId != null && listRead && !projects.some((p) => p.id === currentProjectId)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setProject(null);
    }
  }, [projects, listRead, currentProjectId, setProject, hostSelect]);

  const currentProject = useMemo(
    () => projects.find((p) => p.id === currentProjectId) ?? null,
    [projects, currentProjectId],
  );

  const value = useMemo<ProjectScopeValue>(
    () => ({ projects, loading, currentProjectId, currentProject, hostProject, setProject, reload, adoptProject }),
    [projects, loading, currentProjectId, currentProject, hostProject, setProject, reload, adoptProject],
  );

  return <ProjectScopeContext.Provider value={value}>{children}</ProjectScopeContext.Provider>;
}

export function useProjectScope(): ProjectScopeValue {
  const ctx = useContext(ProjectScopeContext);
  if (!ctx) throw new Error('useProjectScope must be used within a ProjectScopeProvider');
  return ctx;
}

/**
 * Non-throwing variant: returns null when there is no ProjectScopeProvider above
 * (e.g. the public/marketing shell or the embed surfaces, which scope project
 * explicitly). Shared chrome like the TopBar switcher uses this to degrade
 * gracefully instead of crashing outside the authenticated app shell.
 */
export function useOptionalProjectScope(): ProjectScopeValue | null {
  return useContext(ProjectScopeContext);
}

/**
 * The tenant's project list for a picker or a filter.
 *
 * From the provider when one is above — the shell loads the list ONCE, and a
 * lens that fetched its own copy was a second request for the same twenty rows
 * on every mount — and loaded here otherwise, so the same component works on the
 * surfaces (embed, guest) that have no shell. Either way the consumer holds no
 * state and no effect of its own.
 */
export function useProjects(): Project[] {
  const scope = useOptionalProjectScope();
  const [own, setOwn] = useState<Project[]>([]);
  useEffect(() => {
    if (scope) return;
    let live = true;
    fetchProjects()
      .then((list) => { if (live) setOwn(list); })
      .catch(() => { if (live) setOwn([]); });
    return () => { live = false; };
  }, [scope]);
  return scope ? scope.projects : own;
}
