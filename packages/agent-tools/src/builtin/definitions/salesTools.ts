import { named } from './named.js';
import { B, N, obj, S } from '../builtinToolSchema.js';

export const salesTools = named({
  'sales.workspace_get': {
    description: 'Load the signed-in sales associate’s complete CRM workspace (contacts, campaigns, weekly goals, and shared coaching notes). A superadmin may pass associateUserId to review that associate inside their shared sales canvas.',
    parameters: obj({ associateUserId: S }),
    mutates: false,
  },
  'sales.contacts_create': {
    description: 'Create a durable CRM contact from the sales canvas. Use market to identify the target segment and stage to place it in the pipeline.',
    mutates: true,
  },
  'sales.contacts_update': {
    description: 'Update a CRM contact or move it to another pipeline stage. Stage changes record the contact touch time.',
    mutates: true,
  },
  'sales.campaigns_create': {
    description: 'Create a durable sales or marketing campaign from the canvas. This authors and tracks the campaign; use connected marketing/email MCP tools for provider delivery when configured.',
    parameters: obj({ associateUserId: S, name: S, market: S, subject: S }, ['name']),
    mutates: true,
  },
  'sales.campaigns_update': {
    description: 'Update campaign execution state or recorded delivery metrics from the sales canvas.',
    mutates: true,
  },
  'sales.goals_set': {
    description: 'Set weekly outreach, new-contact, and meeting targets for a sales associate.',
    parameters: obj({ associateUserId: S, outreachTarget: N, contactsTarget: N, meetingsTarget: N }),
    mutates: true,
  },
  'sales.revenue_plan_set': {
    description: 'Set the associate revenue goal and signup/conversion notification preferences. Returns current commission rules so Brain can calculate the required conversions by plan and billing cycle.',
    parameters: obj({ associateUserId: S, revenueGoalDollars: N, notifyOnSignup: B, notifyOnConversion: B }, ['revenueGoalDollars']),
    mutates: true,
  },
  'sales.coaching_note_add': {
    description: 'Superadmin-only: add a shared coaching note to an associate’s sales canvas and pipeline.',
    parameters: obj({ associateUserId: S, body: S }, ['associateUserId', 'body']),
    mutates: true,
  },
});
