/**
 * The Agents tab's ROLES (Work mode): who executes and who reviews.
 *  - Auto Flow: the plan `planAgentFlow` made, read-only - the coordinator picked.
 *  - Manual: an agent select per role (choosing the other role's agent swaps the two), and a model select only for a
 *    role BuilderForce holds - an installed agent always runs on its own model.
 * Every change goes out as a policy through `commit`; nothing here persists.
 */
import {
  BUILDERFORCE_FLOW_AGENT_ID,
  activeModelKey,
  groupModelItems,
  pinAgentRole,
  pinRoleModel,
  type AgentFlowPlan,
  type AgentFlowPolicy,
  type AgentRole,
  type LocalAgentOption,
  type ModelIdentityContext,
  type ModelItem,
  type ViewerTier,
} from '@seanhogg/builderforce-brain-embedded';
import { fillTokens, flowAgentName, flowRoleModelText } from './agentFlowView';
import { modelGroupLabel } from './ModelGroupList';
import type { PromptOptionsLabels } from './types';

type RoleName = 'executor' | 'reviewer';

export interface RolesSectionProps {
  labels: PromptOptionsLabels;
  policy: AgentFlowPolicy;
  plan: AgentFlowPlan;
  installed: readonly LocalAgentOption[];
  items: readonly ModelItem[];
  identity: ModelIdentityContext;
  tier: ViewerTier;
  commit: (policy: AgentFlowPolicy) => void;
}

function AutoRoles({ labels, plan, installed, items, identity }: Pick<RolesSectionProps, 'labels' | 'plan' | 'installed' | 'items' | 'identity'>) {
  const row = (title: string, role: AgentRole | null) => (
    <div className="bf-agents__roleRow" key={title}>
      <dt>{title}</dt>
      <dd>
        {role ? flowAgentName(role.agent, installed, labels) : labels.agentsReviewClone}
        {role && <small> · {flowRoleModelText(role, items, identity, labels)}</small>}
      </dd>
    </div>
  );
  return (
    <>
      <div className="bf-pmenu__group">{labels.agentsRolesAuto}</div>
      <dl className="bf-agents__roles">
        {row(labels.agentsExecutes, plan.executor)}
        {row(labels.agentsReviews, plan.reviewer)}
      </dl>
    </>
  );
}

/** A role's model: the same tier-filtered, grouped list the coordinator shows, as a select. */
function RoleModelSelect({ labels, role, plan, items, tier, onPick }: {
  labels: PromptOptionsLabels;
  role: RoleName;
  plan: AgentFlowPlan;
  items: readonly ModelItem[];
  tier: ViewerTier;
  onPick: (item: ModelItem) => void;
}) {
  const current = plan[role]?.model;
  const value = current && typeof current === 'object' ? activeModelKey(current) : '';
  const sections = groupModelItems(items, tier);
  const roleName = role === 'executor' ? labels.agentsExecutes : labels.agentsReviews;
  return (
    <select
      className="bf-agents__select"
      value={value}
      aria-label={fillTokens(labels.agentsRoleModel, { role: roleName })}
      onChange={(e) => {
        const picked = items.find((item) => item.key === e.target.value);
        if (picked) onPick(picked);
      }}
    >
      {value === '' && <option value="" disabled>{labels.agentsNoModel}</option>}
      {sections.map((section) => (
        <optgroup key={section.group} label={modelGroupLabel(section.group, labels)}>
          {section.items.map((item) => (
            // An option holds one line of text: a model that cannot run here carries its reason beside its name.
            <option key={item.key} value={item.key} disabled={item.unavailable}>{item.unavailable ? `${item.label} · ${item.detail}` : item.label}</option>
          ))}
          {section.poolPinsLocked && <option disabled value="">{labels.agentsPinPool} · {labels.agentsProBadge}</option>}
        </optgroup>
      ))}
    </select>
  );
}

function ManualRole({ labels, role, title, props }: { labels: PromptOptionsLabels; role: RoleName; title: string; props: RolesSectionProps }) {
  const { policy, plan, installed, items, tier, commit } = props;
  const holder = plan[role];
  const choices = [{ id: BUILDERFORCE_FLOW_AGENT_ID, label: labels.agentsBuilderForce }, ...installed.filter((agent) => agent.available).map((agent) => ({ id: agent.id, label: agent.label }))];
  return (
    <div className="bf-agents__roleBlock">
      <label className="bf-agents__label">
        {title}
        <select
          className="bf-agents__select"
          value={holder?.agent ?? BUILDERFORCE_FLOW_AGENT_ID}
          onChange={(e) => commit(pinAgentRole(policy, plan, role, e.target.value))}
        >
          {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
        </select>
      </label>
      {holder && holder.agent === BUILDERFORCE_FLOW_AGENT_ID ? (
        <RoleModelSelect
          labels={labels}
          role={role}
          plan={plan}
          items={items}
          tier={tier}
          onPick={(item) => commit(pinRoleModel(policy, role, item.selection))}
        />
      ) : holder ? (
        <span className="bf-agents__own">{fillTokens(labels.agentsUsesOwnModel, { name: flowAgentName(holder.agent, installed, labels) })}</span>
      ) : null}
    </div>
  );
}

export function RolesSection(props: RolesSectionProps) {
  const { labels, policy } = props;
  if (policy.mode !== 'manual') return <AutoRoles {...props} />;
  return (
    <>
      <div className="bf-pmenu__group">{labels.agentsRolesManual}</div>
      <div className="bf-agents__pick">
        <ManualRole labels={labels} role="executor" title={labels.agentsExecutesChanges} props={props} />
        <ManualRole labels={labels} role="reviewer" title={labels.agentsReviewsChanges} props={props} />      </div>
    </>
  );
}
