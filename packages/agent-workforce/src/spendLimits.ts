/**
 * The limits that bind ONE agent or ONE department rather than the whole workforce: an agent's `budget.tokens` (a hard per-UTC-day
 * token cap, `spendTokens.ts`) and a department's `budget {usdPerDay?, usdPerMonth?}` (`spendDepartments.ts`). The ledger (`spend.ts`)
 * composes this: it asks `gate` before a turn is admitted or reserved, and tells `charge` what a settled turn cost.
 *
 * A reached limit refuses THAT agent (or that department's agents) alone, saying why; it never suspends the workforce, so another
 * department goes on running. The first time a limit is reached in a period it is announced on the same `budget.threshold.reached`
 * event the workforce's caps use, told apart by `kind`.
 *
 * Department spend is judged on SETTLED spend (a department's in-flight holds are not tracked), so concurrent turns of one
 * department can overshoot its cap by what was in flight, as one call already in flight is never aborted.
 */
import type { EventLog } from "./events.js";
import type { WorkforceAgent, WorkforceDepartment } from "./org.js";
import { MC_PER_USD } from "./pricing.js";
import { createDepartmentBook, type DepartmentCap, type DepartmentSpend } from "./spendDepartments.js";
import { createTokenBook } from "./spendTokens.js";

/** Why an agent's next turn was refused for its own or its department's limit. */
export interface LimitRefusal {
  kind: "tokens" | "department";
  /** The sentence `assign` and a cancelled assignment say. */
  message: string;
  /** What the limit has left, in millicents (0 for a token limit: it is not money). */
  remainingMc: number;
}

/** The saved part of the ledger these limits own (both optional: a checkpoint from before them has neither). */
export interface LimitsSnapshot {
  agentTokens?: Record<string, number>;
  departments?: Record<string, DepartmentSpend>;
}

/** What `workforce_status` reports of the limits. */
export interface LimitsStatus {
  agentTokens: Array<{ id: string; used: number; cap: number }>;
  departments: Array<{ id: string; spentUsd: number; capUsd: number | null; monthSpentUsd: number; monthCapUsd: number | null }>;
}

export interface LimitsDeps {
  log: EventLog;
  now(): number;
  departments: readonly WorkforceDepartment[];
}

const mcOf = (usd: number | undefined): number | undefined => (usd !== undefined ? Math.round(usd * MC_PER_USD) : undefined);

export function createSpendLimits(deps: LimitsDeps) {
  const caps: Record<string, DepartmentCap> = {};
  for (const department of deps.departments) {
    if (department.budget) caps[department.id] = { dayMc: mcOf(department.budget.usdPerDay), monthMc: mcOf(department.budget.usdPerMonth) };
  }
  const tokens = createTokenBook(deps.now);
  const departments = createDepartmentBook(deps.now, caps);

  const tokenCapOf = (agent: Pick<WorkforceAgent, "budget">) => agent.budget?.tokens;

  return {
    /** The reason this agent's next turn (expected to cost `neededMc`) is refused for its own or its department's limit, or undefined when none binds. */
    gate(agent: WorkforceAgent, neededMc: number): LimitRefusal | undefined {
      const cap = tokenCapOf(agent);
      if (tokens.exhausted(agent.id, cap)) {
        return { kind: "tokens", remainingMc: 0, message: `Agent "${agent.id}" has used its ${cap} token daily budget; it can work again tomorrow (UTC) or when the budget is raised.` };
      }
      const id = agent.department;
      if (id === undefined) return undefined;
      const left = departments.leftMc(id);
      if (left === undefined || left >= neededMc) return undefined;
      const period = departments.reached(id);
      return {
        kind: "department",
        remainingMc: left,
        message: period === "month"
          ? `The "${id}" department's monthly budget is spent; its agents resume next month (UTC) or when the budget is raised.`
          : period === "day"
            ? `The "${id}" department's daily budget is spent; its agents resume tomorrow (UTC) or when the budget is raised.`
            : `The "${id}" department's budget has less left than the next turn is expected to cost.`,
      };
    },

    /** A turn settled: its tokens count against the agent's day and its millicents against the agent's department; a limit it reaches is announced once per period. */
    charge(agent: WorkforceAgent, mc: number, turnTokens: number, estimated = false): void {
      const cap = tokenCapOf(agent);
      if (turnTokens > 0) {
        const used = tokens.record(agent.id, turnTokens);
        if (cap !== undefined && used >= cap && tokens.firstAnnounce(agent.id)) {
          deps.log.emit({ type: "budget.threshold.reached", kind: "tokens", agentId: agent.id, spentMc: 0, capMc: 0, spentTokens: used, capTokens: cap });
        }
      }
      const id = agent.department;
      if (id === undefined) return;
      departments.charge(id, mc);
      const period = departments.reached(id);
      if (period === undefined || !departments.firstAnnounce(id, period)) return;
      const capMc = (period === "month" ? departments.cap(id)?.monthMc : departments.cap(id)?.dayMc)!;
      deps.log.emit({
        type: "budget.threshold.reached",
        kind: "department",
        departmentId: id,
        spentMc: period === "month" ? departments.monthSpentMc(id) : departments.spentMc(id),
        capMc,
        ...(period === "month" ? { cap: "month" as const } : {}),
        ...(estimated ? { estimated: true as const } : {}),
      });
    },

    snapshot(): LimitsSnapshot {
      const agentTokens = tokens.snapshot();
      const saved = departments.snapshot();
      return { ...(agentTokens ? { agentTokens } : {}), ...(saved ? { departments: saved } : {}) };
    },

    /** Restore what a saved ledger kept (`day`/`month`: the periods it was saved in). A ledger saved before these limits restores empty. */
    restore(saved: LimitsSnapshot, day: string, month: string): void {
      tokens.restore(saved.agentTokens, day);
      departments.restore(saved.departments, day, month);
    },

    status(agents: readonly Pick<WorkforceAgent, "id" | "budget">[]): LimitsStatus {
      return {
        agentTokens: agents.flatMap((agent) => (agent.budget?.tokens !== undefined ? [{ id: agent.id, used: tokens.used(agent.id), cap: agent.budget.tokens }] : [])),
        departments: departments.ids().map((id) => {
          const cap = departments.cap(id)!;
          return {
            id,
            spentUsd: departments.spentMc(id) / MC_PER_USD,
            capUsd: cap.dayMc !== undefined ? cap.dayMc / MC_PER_USD : null,
            monthSpentUsd: departments.monthSpentMc(id) / MC_PER_USD,
            monthCapUsd: cap.monthMc !== undefined ? cap.monthMc / MC_PER_USD : null,
          };
        }),
      };
    },
  };
}

export type SpendLimits = ReturnType<typeof createSpendLimits>;
