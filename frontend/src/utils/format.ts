import type { RiskLevel, Severity } from '@/types';

export const riskColor: Record<RiskLevel, string> = {
  LOW: '#22c55e',
  MODERATE: '#eab308',
  HIGH: '#f97316',
  CRITICAL: '#ef4444',
};

export const riskBg: Record<RiskLevel, string> = {
  LOW: 'bg-green-500/10 text-green-400 ring-green-500/30',
  MODERATE: 'bg-yellow-500/10 text-yellow-300 ring-yellow-500/30',
  HIGH: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  CRITICAL: 'bg-red-500/10 text-red-400 ring-red-500/30',
};

export const severityColor: Record<Severity, string> = {
  MINOR: 'bg-green-500/10 text-green-400 ring-green-500/30',
  MODERATE: 'bg-yellow-500/10 text-yellow-300 ring-yellow-500/30',
  SEVERE: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  EXTREME: 'bg-red-500/10 text-red-400 ring-red-500/30',
};

export const statusStyle: Record<string, string> = {
  ACTIVE: 'bg-green-500/10 text-green-400 ring-green-500/30',
  OPERATIONAL: 'bg-green-500/10 text-green-400 ring-green-500/30',
  AVAILABLE: 'bg-green-500/10 text-green-400 ring-green-500/30',
  OPEN: 'bg-green-500/10 text-green-400 ring-green-500/30',
  VERIFIED: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30',
  ACKNOWLEDGED: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30',
  ASSIGNED: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30',
  IN_PROGRESS: 'bg-cyan-500/10 text-cyan-300 ring-cyan-500/30',
  EN_ROUTE: 'bg-blue-500/10 text-blue-300 ring-blue-500/30',
  MAINTENANCE: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  RESTRICTED: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  FULL: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  DEGRADED: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  UNVERIFIED: 'bg-yellow-500/10 text-yellow-300 ring-yellow-500/30',
  SIMULATED: 'bg-violet-500/10 text-violet-300 ring-violet-500/30',
  DRAFT: 'bg-slate-500/10 text-slate-300 ring-slate-500/30',
  OFFLINE: 'bg-red-500/10 text-red-400 ring-red-500/30',
  BLOCKED: 'bg-red-500/10 text-red-400 ring-red-500/30',
  CRITICAL: 'bg-red-500/10 text-red-400 ring-red-500/30',
  EXPIRED: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
  REJECTED: 'bg-red-500/10 text-red-400 ring-red-500/30',
  RESOLVED: 'bg-green-500/10 text-green-400 ring-green-500/30',
  CLOSED: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
  NOT_CONFIGURED: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
};

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function formatCompact(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(value);
}

export function formatDate(value: string | null | undefined, includeTime = true): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : { year: 'numeric' }),
  });
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return '—';
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return `${Math.round(seconds)}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
