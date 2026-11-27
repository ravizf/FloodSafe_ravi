import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CloudRain,
  Droplets,
  Gauge,
  Home,
  Megaphone,
  Radio,
  RefreshCw,
  ShieldAlert,
  Siren,
  Waves,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApi } from '@/hooks/useApi';
import {
  Badge,
  DataRow,
  ErrorState,
  LinkButton,
  LoadingPanel,
  PageHeader,
  Panel,
  RiskBadge,
  StatCard,
} from '@/components/ui';
import { formatDate, formatNumber, riskColor, statusStyle, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { DashboardSummary, PlatformStatus } from '@/types';

const tooltipStyle = {
  background: '#0a1628',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  fontSize: 11,
  color: '#e2e8f0',
};

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useApi<DashboardSummary>('/dashboard/summary', { pollMs: 30000 });
  const { data: platform } = useApi<PlatformStatus>('/system/status');

  const riskData = useMemo(
    () => data?.risk_distribution.map((entry) => ({ ...entry, color: riskColor[entry.level] })) ?? [],
    [data],
  );

  if (loading && !data) {
    return (
      <div>
        <PageHeader eyebrow="Command centre" title="Operational overview" description="Loading basin telemetry and emergency posture." />
        <LoadingPanel label="Synchronising command data" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader eyebrow="Command centre" title="Operational overview" description="Basin-wide situation awareness." />
        <ErrorState message={error ?? 'Dashboard data unavailable'} onRetry={reload} />
      </div>
    );
  }

  const { kpis } = data;
  const totalZones = riskData.reduce((sum, entry) => sum + entry.count, 0) || 1;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Command centre / demonstration posture"
        title="Operational overview"
        description="Consolidated basin telemetry, simulated flood-risk indicators and emergency-response posture for the FloodSafe demonstration area."
        actions={
          <>
            <div className="hidden items-center gap-2 rounded-lg border border-white/[0.07] bg-navy-850/70 px-3 py-2 text-[10px] text-slate-500 sm:flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-green-400" />
              Synced {formatDate(data.generated_at)}
            </div>
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="rounded-lg border border-white/10 bg-navy-850/70 p-2 text-slate-400 transition hover:border-cyan-500/30 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label={loading ? 'Refreshing dashboard' : 'Refresh dashboard'}
            >
              <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
            </button>
            <Link
              to="/map"
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/15"
            >
              Tactical map
              <ArrowUpRight size={13} />
            </Link>
          </>
        }
      />

      {platform?.capabilities && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            {
              label: 'Spatial storage',
              value: String(platform.capabilities.postgis?.storage_mode ?? 'unknown'),
              ok: Boolean(platform.capabilities.postgis?.storage_mode === 'postgis'),
            },
            {
              label: 'ML engine',
              value: String(platform.capabilities.machine_learning?.selected_model ?? platform.capabilities.machine_learning?.active_engine ?? 'baseline'),
              ok: Boolean(platform.capabilities.machine_learning?.available),
            },
            {
              label: 'Live providers',
              value: String(platform.capabilities.live_data?.overall ?? 'unknown'),
              ok: platform.capabilities.live_data?.overall === 'OK',
            },
            {
              label: 'Notifications',
              value: platform.capabilities.notifications?.live_send_enabled ? 'live SMTP' : 'sandbox',
              ok: false,
            },
          ].map((item) => (
            <span
              key={item.label}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-navy-850/70 px-2.5 py-1.5 text-[9px] text-slate-400"
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', item.ok ? 'bg-green-400' : 'bg-orange-400')} />
              <span className="uppercase tracking-wider text-slate-500">{item.label}</span>
              <span className="font-mono text-slate-300">{item.value}</span>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-orange-500/15 bg-orange-500/[0.04] px-3 py-2">
        <ShieldAlert size={13} className="text-orange-400" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-orange-300">Demonstration data</span>
        <span className="hidden text-[10px] text-slate-500 sm:inline">
          All station readings, risk zones and advisories are synthetic. This is not an operational warning system.
        </span>
        <Badge tone="SIMULATED" className="ml-auto">
          {data.data_provenance}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label="Monitoring stations"
          value={kpis.total_stations}
          icon={Radio}
          tone="cyan"
          detail={`${data.station_status.ACTIVE ?? 0} active · ${data.station_status.MAINTENANCE ?? 0} maintenance`}
        />
        <StatCard
          label="Active stations"
          value={kpis.active_stations}
          icon={Activity}
          tone="green"
          detail={`${data.station_status.OFFLINE ?? 0} offline in network`}
        />
        <StatCard
          label="Critical flood zones"
          value={kpis.critical_zones}
          icon={Siren}
          tone="red"
          detail="Red-tier simulated exposure"
        />
        <StatCard
          label="Severe flood zones"
          value={kpis.severe_zones}
          icon={AlertTriangle}
          tone="orange"
          detail={`${kpis.critical_and_high_zones} high + critical total`}
        />
        <StatCard
          label="Current rainfall"
          value={formatNumber(kpis.current_rainfall_mm_hr)}
          unit="mm/hr"
          icon={CloudRain}
          tone="blue"
          detail="Mean latest station intensity"
        />
        <StatCard
          label="Mean water level"
          value={formatNumber(kpis.current_water_level_m, 2)}
          unit="m"
          icon={Waves}
          tone="cyan"
          detail="Across reporting stations"
        />
        <StatCard
          label="Soil moisture"
          value={formatNumber(kpis.soil_moisture_pct)}
          unit="%"
          icon={Droplets}
          tone="violet"
          detail="Catchment saturation indicator"
        />
        <StatCard
          label="Overall risk score"
          value={formatNumber(kpis.overall_risk_score)}
          unit="/ 100"
          icon={Gauge}
          tone={kpis.overall_risk_category === 'CRITICAL' ? 'red' : kpis.overall_risk_category === 'HIGH' ? 'orange' : 'green'}
          detail="Mean simulated zone score"
          trend={<RiskBadge level={kpis.overall_risk_category} />}
        />
        <StatCard
          label="Active advisories"
          value={kpis.active_advisories}
          icon={Megaphone}
          tone="orange"
          detail={`${data.quick_stats.predictions} predictions logged`}
        />
        <StatCard
          label="Shelter capacity available"
          value={kpis.available_shelter_capacity.toLocaleString('en-IN')}
          icon={Home}
          tone="green"
          detail={`${kpis.open_shelters} shelters open · ${kpis.shelter_occupied} occupied`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="Rainfall intensity — last 24 hours"
          subtitle="Mean simulated station rainfall intensity (mm/hr)"
          accent="linear-gradient(90deg, transparent, rgba(34,211,238,0.7), transparent)"
          action={<Badge tone="SIMULATED">Synthetic series</Badge>}
        >
          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.rainfall_series} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="rainfallFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.42} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={26} />
                <YAxis tickLine={false} axisLine={false} width={48} unit=" mm" />
                <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => [`${value} mm/hr`, 'Rainfall']} />
                <Area type="monotone" dataKey="rainfall_mm_hr" stroke="#22d3ee" strokeWidth={2} fill="url(#rainfallFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="Flood-risk distribution"
          subtitle={`${totalZones} simulated flood zones`}
          action={<LinkButton onClick={() => navigate('/map')}>Map view</LinkButton>}
        >
          <div className="relative h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={riskData} dataKey="count" nameKey="level" innerRadius={54} outerRadius={78} paddingAngle={4} stroke="none">
                  {riskData.map((entry) => (
                    <Cell key={entry.level} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} formatter={(value: number, name: string) => [`${value} zones`, name]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl font-semibold text-white">{kpis.critical_and_high_zones}</span>
              <span className="text-[8px] uppercase tracking-[0.16em] text-slate-500">high + critical</span>
            </div>
          </div>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {riskData.map((entry) => (
              <div key={entry.level} className="flex items-center justify-between rounded-md bg-white/[0.025] px-2 py-1.5">
                <span className="flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="h-2 w-2 rounded-sm" style={{ background: entry.color }} />
                  {entry.level}
                </span>
                <span className="font-mono text-[11px] font-semibold text-slate-200">{entry.count}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="Basin water-level trend — last 24 hours"
          subtitle="Mean simulated stage across reporting stations (m)"
          accent="linear-gradient(90deg, transparent, rgba(59,130,246,0.7), transparent)"
        >
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.water_level_series} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={26} />
                <YAxis tickLine={false} axisLine={false} width={48} unit=" m" domain={[0, 'auto']} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => [`${value} m`, 'Mean stage']} />
                <Line type="monotone" dataKey="water_level_m" stroke="#60a5fa" strokeWidth={2.2} dot={false} activeDot={{ r: 3, fill: '#22d3ee' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Recent advisories" subtitle="Latest CAP-inspired demonstration messages" action={<LinkButton onClick={() => navigate('/advisories')}>Centre</LinkButton>}>
          <div className="space-y-2">
            {data.recent_advisories.length === 0 && <p className="py-8 text-center text-xs text-slate-500">No advisories recorded.</p>}
            {data.recent_advisories.slice(0, 4).map((advisory) => (
              <Link
                key={advisory.id}
                to="/advisories"
                className="block rounded-lg border border-white/[0.05] bg-white/[0.018] p-2.5 transition hover:border-cyan-500/20 hover:bg-cyan-500/[0.03]"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={advisory.severity}>{advisory.severity}</Badge>
                  <span className="text-[9px] text-slate-600">{timeAgo(advisory.issued_at)}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-snug text-slate-300">{advisory.headline}</p>
                <div className="mt-1 flex items-center justify-between">
                  <span className="truncate text-[9px] text-slate-500">{advisory.zone_name ?? 'Basin-wide'}</span>
                  <Badge tone={advisory.status}>{advisory.status}</Badge>
                </div>
              </Link>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg border border-dashed border-white/10 px-2.5 py-2 text-[9px] text-slate-500">
            <span>DEMO label enforced on all generated advisories</span>
            <span className="font-mono text-orange-400">CAP</span>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="Recent sensor readings"
          subtitle="Latest observations received from the telemetry network"
          action={<LinkButton onClick={() => navigate('/telemetry')}>Open telemetry</LinkButton>}
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="data-table min-w-[640px]">
              <thead>
                <tr>
                  <th>Station</th>
                  <th>Stage</th>
                  <th>Rain</th>
                  <th>Rise</th>
                  <th>Soil</th>
                  <th>Source</th>
                  <th>Recorded</th>
                </tr>
              </thead>
              <tbody>
                {data.recent_readings.map((reading) => (
                  <tr key={reading.id}>
                    <td>
                      <p className="font-medium text-slate-200">{reading.station_name}</p>
                      <p className="font-mono text-[9px] text-slate-500">{reading.station_code}</p>
                    </td>
                    <td className="font-mono text-slate-200">{formatNumber(reading.water_level_m, 2)} m</td>
                    <td className="font-mono">{formatNumber(reading.rainfall_intensity_mm_hr)} mm/hr</td>
                    <td className={reading.rate_of_rise_m_hr > 0.15 ? 'font-mono text-orange-400' : 'font-mono text-slate-400'}>
                      {formatNumber(reading.rate_of_rise_m_hr, 2)} m/hr
                    </td>
                    <td className="font-mono">{formatNumber(reading.soil_moisture_pct, 0)}%</td>
                    <td>
                      <Badge tone={reading.source}>{reading.source}</Badge>
                    </td>
                    <td className="whitespace-nowrap text-[10px] text-slate-500">{formatDate(reading.recorded_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="System health" subtitle="Service posture and data provenance">
            <div className="space-y-2.5">
              {data.system_health.map((item) => (
                <div key={item.name} className="flex items-start gap-2.5">
                  <span
                    className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                      item.status === 'OPERATIONAL' ? 'bg-green-400' : item.status === 'DEGRADED' ? 'bg-orange-400' : 'bg-violet-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-slate-300">{item.name}</p>
                      <Badge tone={item.status} className="shrink-0">
                        {item.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-slate-500">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Shelter posture" subtitle="Demonstration facilities">
            <DataRow label="Open shelters" value={`${kpis.open_shelters}`} />
            <DataRow label="Total capacity" value={kpis.shelter_total_capacity.toLocaleString('en-IN')} />
            <DataRow label="Occupied" value={kpis.shelter_occupied.toLocaleString('en-IN')} />
            <DataRow
              label="Utilisation"
              value={
                <span className={statusStyle.OPEN ? '' : ''}>
                  {kpis.shelter_total_capacity
                    ? `${Math.round((kpis.shelter_occupied / kpis.shelter_total_capacity) * 100)}%`
                    : '—'}
                </span>
              }
            />
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-cyan-400"
                style={{
                  width: `${kpis.shelter_total_capacity ? Math.min(100, (kpis.shelter_occupied / kpis.shelter_total_capacity) * 100) : 0}%`,
                }}
              />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
