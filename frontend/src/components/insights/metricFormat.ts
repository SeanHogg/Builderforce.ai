import type { InsightFormatters } from './format';
import type { ForecastUnit } from '@/lib/forecastApi';

export function ordinal(n: number | null): string {
  if (n == null) return '—';
  const v = Math.round(n);
  const rem100 = v % 100;
  const rem10 = v % 10;
  let suffix = 'th';
  if (rem100 < 11 || rem100 > 13) {
    if (rem10 === 1) suffix = 'st';
    else if (rem10 === 2) suffix = 'nd';
    else if (rem10 === 3) suffix = 'rd';
  }
  return `${v}${suffix}`;
}

export function fmtDur(hours: number): string {
  if (hours <= 0) return '—';
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 24) return `${hours.toFixed(hours < 10 ? 1 : 0)}h`;
  const d = Math.floor(hours / 24);
  const h = Math.round(hours % 24);
  return h ? `${d}d ${h}h` : `${d}d`;
}

export function unitFormatter(f: InsightFormatters, unit: ForecastUnit): (v: number) => string {
  if (unit === 'usd') return (v) => f.usd(v);
  if (unit === 'pct') return (v) => `${Math.round(v * 10) / 10}%`;
  if (unit === 'hours') return (v) => `${Math.round(v * 10) / 10}h`;
  return (v) => f.int(v);
}
