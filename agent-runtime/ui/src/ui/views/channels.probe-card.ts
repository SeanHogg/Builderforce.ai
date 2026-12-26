import { html, nothing } from "lit";
import { formatRelativeTimestamp } from "../format.ts";
import { renderChannelConfigSection } from "./channels.config.ts";
import type { ChannelKey, ChannelsProps } from "./channels.types.ts";

/** What every channel that supports a connection probe reports. */
export type ProbedChannelStatus = {
  configured: boolean;
  running: boolean;
  lastStartAt?: number | null;
  lastProbeAt?: number | null;
  lastError?: string | null;
  probe?: { ok: boolean; status?: number | null; error?: string | null } | null;
};

export type ProbeCardRow = { label: string; value: string };

function row({ label, value }: ProbeCardRow) {
  return html`<div>
    <span class="label">${label}</span>
    <span>${value}</span>
  </div>`;
}

/** Status card of a channel with a probe button; `detailRows` go between "Running" and "Last start". */
export function renderProbeCard(params: {
  props: ChannelsProps;
  channelId: ChannelKey;
  title: string;
  subtitle: string;
  status?: ProbedChannelStatus | null;
  accountCountLabel: unknown;
  detailRows?: ProbeCardRow[];
  /** Shown for "Configured" and "Running" while the channel has reported no status. */
  noStatusLabel?: string;
}) {
  const { props, channelId, title, subtitle, status, accountCountLabel } = params;
  const yesNo = (value: boolean | undefined) =>
    status ? (value ? "Yes" : "No") : (params.noStatusLabel ?? "No");
  const when = (at: number | null | undefined) => (at ? formatRelativeTimestamp(at) : "n/a");
  const probe = status?.probe;

  return html`
    <div class="card">
      <div class="card-title">${title}</div>
      <div class="card-sub">${subtitle}</div>
      ${accountCountLabel}

      <div class="status-list" style="margin-top: 16px;">
        ${[
          { label: "Configured", value: yesNo(status?.configured) },
          { label: "Running", value: yesNo(status?.running) },
          ...(params.detailRows ?? []),
          { label: "Last start", value: when(status?.lastStartAt) },
          { label: "Last probe", value: when(status?.lastProbeAt) },
        ].map(row)}
      </div>

      ${
        status?.lastError
          ? html`<div class="callout danger" style="margin-top: 12px;">
            ${status.lastError}
          </div>`
          : nothing
      }

      ${
        probe
          ? html`<div class="callout" style="margin-top: 12px;">
            Probe ${probe.ok ? "ok" : "failed"} ·
            ${probe.status ?? ""} ${probe.error ?? ""}
          </div>`
          : nothing
      }

      ${renderChannelConfigSection({ channelId, props })}

      <div class="row" style="margin-top: 12px;">
        <button class="btn" @click=${() => props.onRefresh(true)}>
          Probe
        </button>
      </div>
    </div>
  `;
}
