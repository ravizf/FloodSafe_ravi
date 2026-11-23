import { useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Beaker,
  CloudRain,
  Droplets,
  Gauge,
  History,
  Play,
  ShieldAlert,
  SlidersHorizontal,
  Waves,
  Wind,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  LoadingPanel,
  PageHeader,
  Panel,
  RiskBadge,
  RiskGauge,
} from '@/components/ui';
import { formatDate, formatNumber, riskColor } from '@/utils/format';
import type { Page, SimulationHistory, SimulationResult } from '@/types';

const defaults = {
  scenario_name: 'Monsoon compound scenario',
  rainfall_rate_mm_hr: 65,
  storm_duration_hours: 6,
  dam_discharge_m3s: 120,
  tidal_surge_m: 0.2,
  soil_saturation_pct: 70,
  base_water_level_m: 2.2,
  flood_stage_m: 4.5,
  catchment_area_km2: 45,
  drainage_capacity_index: 55,
  land_use_runoff_coefficient: 0.6,
  elevation_m: 245,
};

const presets = [
  {
    name: 'Moderate shower',
    description: 'Short urban rainfall event',
    values: { rainfall_rate_mm_hr: 28, storm_duration_hours: 3, dam_discharge_m3s: 35, tidal_surge_m: 0.05, soil_saturation_pct: 50, base_water_level_m: 1.8, drainage_capacity_index: 68 },
  },
  {
    name: 'Monsoon burst',
    description: 'Intense six-hour storm',
    values: { rainfall_rate_mm_hr: 72, storm_duration_hours: 6, dam_discharge_m3s: 140, tidal_surge_m: 0.2, soil_saturation_pct: 78, base_water_level_m: 2.6, drainage_capacity_index: 48 },
  },
  {
    name: 'Compound extreme',
    description: 'Rain, dam release and surge',
    values: { rainfall_rate_mm_hr: 110, storm_duration_hours: 10, dam_discharge_m3s: 260, tidal_surge_m: 0.8, soil_saturation_pct: 94, base_water_level_m: 3.2, drainage_capacity_index: 32, land_use_runoff_coefficient: 0.82 },
  },
];

const tooltipStyle = {
  background: '#0a1628',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  fontSize: 11,
  color: '#e2e8f0',
};

function TimelineChart({ result }: { result: SimulationResult }) {
  return (
    <div className="h-[320px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={result.timeline} margin={{ top: 12, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="simRain" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="hour" tickLine={false} axisLine={false} unit="h" />
          <YAxis yAxisId="stage" tickLine={false} axisLine={false} width={50} unit=" m" domain={[0, 'auto']} />
          <YAxis yAxisId="rain" orientation="right" tickLine={false} axisLine={false} width={44} unit=" mm" />
          <Tooltip
            contentStyle={tooltipStyle}
            labelFormatter={(hour: number) => `Forecast hour +${hour}`}
            formatter={(value: number, name: string) => {
              if (name === 'water_level_m') return [`${value} m`, 'Water level'];
              if (name === 'rainfall_mm_hr') return [`${value} mm/hr`, 'Rainfall'];
              return [value, name];
            }}
          />
          <Area yAxisId="rain" type="monotone" dataKey="rainfall_mm_hr" stroke="#22d3ee" strokeWidth={1.4} fill="url(#simRain)" />
          <Line yAxisId="stage" type="monotone" dataKey="water_level_m" stroke={riskColor[result.risk_category]} strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
          <ReferenceLine yAxisId="stage" y={result.inputs.flood_stage_m as number} stroke="#ef4444" strokeDasharray="5 4" label={{ value: 'FLOOD STAGE', fill: '#ef4444', fontSize: 9, position: 'insideTopRight' }} />
          <ReferenceLine yAxisId="stage" y={result.peak_water_level_m} stroke="#a78bfa" strokeDasharray="2 4" label={{ value: 'PEAK', fill: '#a78bfa', fontSize: 9, position: 'insideBottomRight' }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SimulatorPage() {
  const { user, openLogin } = useAuth();
  const [form, setForm] = useState(defaults);
  const [advanced, setAdvanced] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { data: history, loading: historyLoading, error: historyError, reload: reloadHistory } =
    useApi<Page<SimulationHistory>>(user ? '/simulations/history?limit=10' : null);

  const applyPreset = (values: Partial<typeof defaults>, name?: string) => {
    setForm((prev) => ({ ...prev, ...values, ...(name ? { scenario_name: name } : {}) }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) {
      openLogin();
      return;
    }
    setLoading(true);
    setError('');
    try {
      const simulation = await api.post<SimulationResult>('/simulations/run', form);
      setResult(simulation);
      await reloadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Scenario laboratory / conceptual hydrology"
        title="Surge simulator"
        description="Explore how rainfall, dam release, tidal surge and catchment saturation combine under a simplified conceptual water-balance routine. All outputs are scenarios."
        actions={<Badge tone="SIMULATED">Scenario model v1</Badge>}
      />

      <Alert tone="warning">
        <strong>Scenario simulation only.</strong> This is a simplified academic water-balance routine, not a validated hydrodynamic
        forecast, inundation map, or operational warning product. It does not solve shallow-water equations or use a DEM.
      </Alert>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.15fr]">
        <Panel title="Scenario definition" subtitle="Five primary drivers plus optional advanced parameters">
          <div className="mb-4 grid gap-2 sm:grid-cols-3">
            {presets.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => applyPreset(preset.values, preset.name)}
                className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 text-left transition hover:border-cyan-500/25 hover:bg-cyan-500/[0.04]"
              >
                <p className="text-[10px] font-semibold text-slate-200">{preset.name}</p>
                <p className="mt-0.5 text-[8px] leading-tight text-slate-500">{preset.description}</p>
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            <Field label="Scenario name" required>
              <Input required value={form.scenario_name} onChange={(event) => setForm({ ...form, scenario_name: event.target.value })} />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { key: 'rainfall_rate_mm_hr' as const, label: 'Rainfall rate', unit: 'mm/hr', icon: CloudRain, min: 0, max: 200, step: 1, color: 'accent-cyan-400' },
                { key: 'storm_duration_hours' as const, label: 'Storm duration', unit: 'hours', icon: Wind, min: 0, max: 36, step: 0.5, color: 'accent-blue-400' },
                { key: 'dam_discharge_m3s' as const, label: 'Dam discharge', unit: 'm³/s', icon: Waves, min: 0, max: 500, step: 5, color: 'accent-violet-400' },
                { key: 'tidal_surge_m' as const, label: 'Tidal surge', unit: 'm', icon: Activity, min: 0, max: 3, step: 0.05, color: 'accent-orange-400' },
                { key: 'soil_saturation_pct' as const, label: 'Soil saturation', unit: '%', icon: Droplets, min: 0, max: 100, step: 1, color: 'accent-green-400' },
              ].map((slider) => (
                <div key={slider.key} className="rounded-lg border border-white/[0.05] bg-white/[0.015] p-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-[10px] font-medium text-slate-300">
                      <slider.icon size={12} className="text-slate-500" />
                      {slider.label}
                    </span>
                    <span className="font-mono text-[11px] text-cyan-300">{form[slider.key]} <span className="text-[8px] text-slate-500">{slider.unit}</span></span>
                  </div>
                  <input
                    type="range"
                    min={slider.min}
                    max={slider.max}
                    step={slider.step}
                    value={form[slider.key]}
                    onChange={(event) => setForm({ ...form, [slider.key]: Number(event.target.value) })}
                    className={`h-1.5 w-full cursor-pointer appearance-none rounded-full bg-navy-700 ${slider.color}`}
                    aria-label={slider.label}
                  />
                </div>
              ))}

              <div className="rounded-lg border border-cyan-500/15 bg-cyan-500/[0.03] p-2.5">
                <p className="text-[9px] uppercase tracking-wider text-cyan-400">Scenario composition</p>
                <p className="mt-1 font-mono text-lg font-semibold text-white">{formatNumber(form.rainfall_rate_mm_hr * form.storm_duration_hours, 0)} <span className="text-[9px] text-slate-500">mm total</span></p>
                <p className="text-[9px] text-slate-500">over {form.storm_duration_hours} h · {form.soil_saturation_pct}% saturated</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAdvanced((prev) => !prev)}
              aria-expanded={advanced}
              aria-controls="advanced-catchment"
              className="flex w-full items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2 text-[10px] font-medium text-slate-400 transition hover:bg-white/[0.02]"
            >
              <span className="flex items-center gap-1.5"><SlidersHorizontal size={12} /> Advanced catchment parameters</span>
              <span className="font-mono text-[9px] text-cyan-500">{advanced ? 'HIDE' : 'SHOW'}</span>
            </button>

            {advanced && (
              <div id="advanced-catchment" className="grid gap-3 rounded-lg border border-white/[0.06] bg-white/[0.01] p-3 sm:grid-cols-2">
                <Field label="Base water level (m)"><Input type="number" step="0.1" value={form.base_water_level_m} onChange={(event) => setForm({ ...form, base_water_level_m: Number(event.target.value) })} /></Field>
                <Field label="Flood stage (m)"><Input type="number" step="0.1" value={form.flood_stage_m} onChange={(event) => setForm({ ...form, flood_stage_m: Number(event.target.value) })} /></Field>
                <Field label="Catchment area (km²)"><Input type="number" step="1" value={form.catchment_area_km2} onChange={(event) => setForm({ ...form, catchment_area_km2: Number(event.target.value) })} /></Field>
                <Field label="Drainage capacity (0-100)"><Input type="number" step="1" min="0" max="100" value={form.drainage_capacity_index} onChange={(event) => setForm({ ...form, drainage_capacity_index: Number(event.target.value) })} /></Field>
                <Field label="Runoff coefficient (0-1)"><Input type="number" step="0.01" min="0.05" max="0.95" value={form.land_use_runoff_coefficient} onChange={(event) => setForm({ ...form, land_use_runoff_coefficient: Number(event.target.value) })} /></Field>
                <Field label="Elevation (m)"><Input type="number" step="1" value={form.elevation_m} onChange={(event) => setForm({ ...form, elevation_m: Number(event.target.value) })} /></Field>
              </div>
            )}

            {error && <Alert tone="error">{error}</Alert>}

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              <p className="text-[9px] text-slate-500">{user ? 'Stored as a SCENARIO run.' : 'Sign in to run and store a scenario.'}</p>
              <Button type="submit" loading={loading} icon={Play}>Run simulation</Button>
            </div>
          </form>
        </Panel>

        <div className="space-y-4">
          <Panel title="Scenario result" subtitle="Peak risk category and model provenance">
            {!result ? (
              <EmptyState title="No scenario executed" detail="Define drivers and run the conceptual simulator. Stored runs are labelled SCENARIO." icon={Beaker} />
            ) : (
              <div>
                <RiskGauge score={result.risk_score} category={result.risk_category} />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Peak water level</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatNumber(result.peak_water_level_m, 2)} <span className="text-[9px] text-slate-500">m</span></p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Runoff volume</p>
                    <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatNumber(result.runoff_volume_m3 / 1e6, 2)} <span className="text-[9px] text-slate-500">M m³</span></p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Scenario</p>
                    <p className="mt-0.5 truncate text-[10px] text-slate-300">{result.scenario_name}</p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Run ID</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-300">{result.simulation_id ?? '—'}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="SIMULATED">{result.data_provenance}</Badge>
                  <span className="font-mono text-[9px] text-slate-500">{result.engine}</span>
                </div>
                <p className="mt-2 flex items-center justify-between gap-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5 text-[9px] text-slate-500">
                  <span>Scenario timestamp</span>
                  <span className="font-mono text-slate-300">{result.created_at ? formatDate(result.created_at) : 'not returned by API'}</span>
                </p>
                <p className="mt-2 rounded-md border border-red-500/15 bg-red-500/[0.04] px-2.5 py-2 text-[9px] leading-relaxed text-red-300/80">{result.caution}</p>
              </div>
            )}
          </Panel>

          {result && (
            <Panel title="Scenario response timeline" subtitle="Conceptual stage response and rainfall profile" action={<Badge tone="SIMULATED">Scenario</Badge>}>
              <TimelineChart result={result} />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500">
                <span>Storm + 12-hour recession · hourly resolution</span>
                <span>{result.timeline.length} scenario points · not a live forecast</span>
              </div>
            </Panel>
          )}
        </div>
      </div>

      {result && (
        <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
          <Panel title="Contributing factors at peak" subtitle="Same weighted-index breakdown used by the prediction engine">
            <div className="space-y-2">
              {result.factors.map((factor) => (
                <div key={factor.key}>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-300">{factor.label}</span>
                    <span className="font-mono text-slate-500">{formatNumber(factor.raw_value, factor.raw_value < 1 ? 2 : 1)} {factor.unit} <span className="text-cyan-400">+{formatNumber(factor.contribution)}</span></span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.05]">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, (factor.contribution / 25) * 100)}%`, background: riskColor[result.risk_category] }} />
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title="Potentially affected zones" subtitle="Candidate prioritisation only">
              <div className="space-y-1.5">
                {result.affected_zones.length === 0 && (
                  <p className="py-4 text-center text-[10px] text-slate-500">No candidate zones matched this scenario.</p>
                )}
                {result.affected_zones.map((zone) => (
                  <div key={zone.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.018] px-2.5 py-2">
                    <div>
                      <p className="text-[11px] font-medium text-slate-200">{zone.name}</p>
                      <p className="text-[9px] text-slate-500">{zone.code} · population {zone.population.toLocaleString('en-IN')}</p>
                    </div>
                    <RiskBadge level={zone.risk_level} />
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Preparedness prompts" subtitle="Generated for the scenario category">
              <div className="space-y-1.5">
                {result.actions.length === 0 && (
                  <p className="py-4 text-center text-[10px] text-slate-500">No preparedness prompts were generated.</p>
                )}
                {result.actions.slice(0, 5).map((action) => (
                  <div key={action} className="flex items-start gap-2">
                    <AlertTriangle size={11} className="mt-0.5 shrink-0 text-orange-400" />
                    <p className="text-[10px] leading-relaxed text-slate-400">{action}</p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      <Panel
        title="Scenario run history"
        subtitle={user ? 'Stored simulation runs from PostgreSQL' : 'Sign in to view stored scenario runs'}
        action={<History size={14} className="text-slate-500" />}
        noPadding
      >
        {!user ? (
          <EmptyState title="Authentication required" detail="Sign in with a demo account to view persisted simulations." icon={ShieldAlert} />
        ) : historyLoading && !history ? (
          <LoadingPanel label="Loading stored simulations" />
        ) : historyError ? (
          <EmptyState title="Simulation history unavailable" detail={historyError} icon={AlertTriangle} />
        ) : !history || history.items.length === 0 ? (
          <EmptyState title="No stored simulations" detail="Runs executed while signed in will appear here." icon={Gauge} />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table min-w-[680px]">
              <thead><tr><th>Scenario</th><th>Score</th><th>Category</th><th>Peak level</th><th>Runoff</th><th>Created</th><th>By</th></tr></thead>
              <tbody>
                {history.items.map((run) => (
                  <tr key={run.id}>
                    <td className="font-medium text-slate-200">{run.scenario_name}</td>
                    <td className="font-mono">{formatNumber(run.risk_score)}</td>
                    <td><RiskBadge level={run.risk_category} /></td>
                    <td className="font-mono">{formatNumber(run.peak_water_level_m, 2)} m</td>
                    <td className="font-mono">{formatNumber(run.runoff_volume_m3 / 1e6, 2)} M m³</td>
                    <td className="text-[10px] text-slate-500">{formatDate(run.created_at)}</td>
                    <td className="text-[10px] text-slate-400">{run.created_by ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
