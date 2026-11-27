import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  CloudRain,
  Droplets,
  Info,
  Layers,
  Mountain,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  TrendingUp,
  Waves,
} from 'lucide-react';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import {
  Alert,
  Badge,
  Button,
  DataRow,
  EmptyState,
  Field,
  Input,
  LoadingPanel,
  Modal,
  PageHeader,
  Panel,
  RiskBadge,
  RiskGauge,
  Select,
} from '@/components/ui';
import { formatDate, formatNumber, riskColor } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { MlStatus, Page, PredictionResult, RiskLevel, Station } from '@/types';

const defaults = {
  rainfall_intensity_mm_hr: 20,
  rainfall_duration_hours: 3,
  water_level_m: 2.5,
  rate_of_rise_m_hr: 0.1,
  soil_saturation_pct: 55,
  elevation_m: 250,
  drainage_capacity_index: 60,
  land_use_runoff_coefficient: 0.55,
  alert_stage_m: 3,
  flood_stage_m: 4.5,
  major_flood_stage_m: 5.5,
};

const fieldMeta: {
  key: keyof typeof defaults;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  icon: typeof CloudRain;
  hint: string;
}[] = [
  { key: 'rainfall_intensity_mm_hr', label: 'Rainfall intensity', unit: 'mm/hr', min: 0, max: 200, step: 1, icon: CloudRain, hint: 'Normalized against 80 mm/hr' },
  { key: 'rainfall_duration_hours', label: 'Rainfall duration', unit: 'hours', min: 0, max: 72, step: 0.5, icon: Activity, hint: 'Reference duration 48 hours' },
  { key: 'water_level_m', label: 'Water level', unit: 'm', min: 0, max: 12, step: 0.05, icon: Waves, hint: 'Compared with configured flood stage' },
  { key: 'rate_of_rise_m_hr', label: 'Rate of rise', unit: 'm/hr', min: -1, max: 2, step: 0.01, icon: TrendingUp, hint: 'Positive rise normalized against 1 m/hr' },
  { key: 'soil_saturation_pct', label: 'Soil saturation', unit: '%', min: 0, max: 100, step: 1, icon: Droplets, hint: 'Catchment antecedent moisture' },
  { key: 'elevation_m', label: 'Terrain elevation', unit: 'm', min: 0, max: 900, step: 1, icon: Mountain, hint: 'Lower elevation increases exposure' },
  { key: 'drainage_capacity_index', label: 'Drainage capacity', unit: '/100', min: 0, max: 100, step: 1, icon: SlidersHorizontal, hint: 'Higher is better; output uses deficiency' },
  { key: 'land_use_runoff_coefficient', label: 'Runoff coefficient', unit: '0-1', min: 0.05, max: 0.95, step: 0.01, icon: Layers, hint: 'Impervious urban surfaces run off more' },
];

const riskOrder: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];

type ThresholdMap = Record<string, { min: number; max: number }>;

const fallbackThresholds: ThresholdMap = {
  LOW: { min: 0, max: 30 },
  MODERATE: { min: 30, max: 55 },
  HIGH: { min: 55, max: 75 },
  CRITICAL: { min: 75, max: 100 },
};

const bandNotes: Record<RiskLevel, string> = {
  LOW: 'Limited hydrological stress; routine monitoring is appropriate.',
  MODERATE: 'Elevated stress; localized ponding and rising stages are plausible.',
  HIGH: 'Significant flood stress; verify shelters, corridors and responder readiness.',
  CRITICAL: 'Severe scenario stress; the highest preparedness tier of this prototype.',
};

function ClassificationRationale({ result, thresholds }: { result: PredictionResult; thresholds?: ThresholdMap }) {
  const bands = thresholds && Object.keys(thresholds).length > 0 ? thresholds : fallbackThresholds;
  const category = result.risk_category as RiskLevel;
  const band = bands[category] ?? fallbackThresholds[category];
  const index = riskOrder.indexOf(category);
  const nextLevel = index >= 0 && index < riskOrder.length - 1 ? riskOrder[index + 1] : null;
  const nextBand = nextLevel ? bands[nextLevel] ?? fallbackThresholds[nextLevel] : null;
  const pointsToNext = nextBand ? Math.max(0, Number((nextBand.min - result.risk_score).toFixed(1))) : null;
  const total = result.factors.reduce((sum, factor) => sum + factor.contribution, 0);
  const drivers = [...result.factors].sort((a, b) => b.contribution - a.contribution).slice(0, 3);

  return (
    <Panel
      title="Why this classification?"
      subtitle={`Score ${formatNumber(result.risk_score)} sits in the ${category} band`}
      action={<Badge tone="SIMULATED">Rule-based</Badge>}
    >
      <p className="text-[11px] leading-relaxed text-slate-300">
        Each of the eight normalized factors is multiplied by a fixed weight and summed. Scores below 30 are
        <span className="text-green-400"> LOW</span>, 30&ndash;54.99 <span className="text-yellow-300">MODERATE</span>, 55&ndash;74.99
        <span className="text-orange-400"> HIGH</span> and 75+ <span className="text-red-400">CRITICAL</span>. This assessment produced
        <span className="font-mono text-white"> {formatNumber(result.risk_score)}</span> points from a factor total of
        <span className="font-mono text-cyan-300"> {formatNumber(total)}</span>, therefore it is classified
        <span className="font-semibold" style={{ color: riskColor[category] }}> {category}</span>.
      </p>

      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {riskOrder.map((level) => {
          const active = level === category;
          return (
            <div
              key={level}
              className={cn('rounded-md border px-1.5 py-2 text-center transition', active ? 'bg-white/[0.06]' : 'bg-white/[0.015]')}
              style={{ borderColor: active ? riskColor[level] : 'rgba(255,255,255,0.05)' }}
            >
              <p className="text-[8px] font-semibold uppercase tracking-wider" style={{ color: active ? riskColor[level] : '#64748b' }}>{level}</p>
              <p className="mt-0.5 font-mono text-[9px] text-slate-400">
                {(bands[level] ?? fallbackThresholds[level]).min}&ndash;{(bands[level] ?? fallbackThresholds[level]).max}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-3 space-y-1.5">
        <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-500">Largest contributions</p>
        {drivers.map((factor) => {
          const share = total > 0 ? (factor.contribution / total) * 100 : 0;
          return (
            <div key={factor.key} className="rounded-lg border border-white/[0.05] bg-white/[0.018] px-2.5 py-2">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="text-slate-300">{factor.label}</span>
                <span className="font-mono text-slate-400">
                  +{formatNumber(factor.contribution)} pts
                  <span className="ml-1.5 text-slate-600">({share.toFixed(0)}% of total)</span>
                </span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.05]">
                <div className="h-full rounded-full" style={{ width: `${share}%`, background: riskColor[category] }} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
          <p className="text-[8px] uppercase tracking-wider text-slate-500">Band position</p>
          <p className="mt-0.5 text-[10px] text-slate-300">
            {bandNoteText(band, result.risk_score, nextLevel, pointsToNext)}
          </p>
        </div>
        <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
          <p className="text-[8px] uppercase tracking-wider text-slate-500">Interpretation</p>
          <p className="mt-0.5 text-[10px] text-slate-300">{bandNotes[category]}</p>
        </div>
      </div>

      <p className="mt-2 text-[9px] leading-relaxed text-slate-500">
        Classification is a deterministic threshold lookup over the weighted score. It is not a trained machine-learning model, and no
        accuracy or validation metric is claimed.
      </p>
    </Panel>
  );
}

function bandNoteText(
  band: { min: number; max: number },
  score: number,
  nextLevel: RiskLevel | null,
  pointsToNext: number | null,
): string {
  if (!nextLevel || pointsToNext === null) {
    return `At ${formatNumber(score)} points this is the highest band (${band.min}–100).`;
  }
  return `${formatNumber(pointsToNext)} points below ${nextLevel}; the current band starts at ${band.min}.`;
}

function LevelStrip({ level }: { level: RiskLevel }) {
  return (
    <div className="mt-3 grid grid-cols-4 gap-1">
      {riskOrder.map((item) => (
        <div
          key={item}
          className={cn('rounded-md border px-1 py-1 text-center text-[8px] font-semibold uppercase tracking-wider', item === level ? 'text-white' : 'text-slate-600')}
          style={{
            borderColor: item === level ? riskColor[item] : 'rgba(255,255,255,0.05)',
            background: item === level ? `${riskColor[item]}22` : 'rgba(255,255,255,0.01)',
          }}
        >
          {item}
        </div>
      ))}
    </div>
  );
}

export function PredictionPage() {
  const { user, openLogin } = useAuth();
  const { data: stationPage } = useApi<Page<Station>>('/stations');
  const {
    data: history,
    loading: historyLoading,
    error: historyError,
    reload: reloadHistory,
  } = useApi<Page<PredictionResult & { id: number; created_by: string | null }>>(
    user ? '/predictions/history?limit=8' : null,
  );
  const { data: methodology, error: methodologyError } = useApi<{
    name: string;
    version: string;
    type: string;
    weights: Record<string, number>;
    thresholds: Record<string, { min: number; max: number }>;
    normalization: Record<string, string>;
    limitations: string[];
    ml_status: string;
  }>('/predictions/methodology');
  const { data: ml } = useApi<MlStatus>('/ml/status');

  const [stationId, setStationId] = useState('');
  const [engine, setEngine] = useState<'baseline' | 'ml'>('baseline');
  const [form, setForm] = useState(defaults);
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [methodOpen, setMethodOpen] = useState(false);

  const stations = stationPage?.items ?? [];
  const selectedStation = stations.find((station) => String(station.id) === stationId);

  useEffect(() => {
    if (!selectedStation) return;
    setForm((prev) => ({
      ...prev,
      water_level_m: selectedStation.latest_water_level_m ?? prev.water_level_m,
      rate_of_rise_m_hr: selectedStation.latest_rate_of_rise_m_hr ?? prev.rate_of_rise_m_hr,
      rainfall_intensity_mm_hr: selectedStation.latest_rainfall_mm ? Number((selectedStation.latest_rainfall_mm * 4).toFixed(1)) : prev.rainfall_intensity_mm_hr,
      soil_saturation_pct: selectedStation.latest_soil_moisture_pct ?? prev.soil_saturation_pct,
      alert_stage_m: selectedStation.alert_stage_m,
      flood_stage_m: selectedStation.flood_stage_m,
      major_flood_stage_m: selectedStation.major_flood_stage_m,
    }));
  }, [selectedStation]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) {
      openLogin();
      return;
    }
    setLoading(true);
    setError('');
    try {
      const payload = {
        ...form,
        ...(stationId ? { station_id: Number(stationId) } : {}),
      };
      const prediction = await api.post<PredictionResult>(`/predictions/run?engine=${engine}`, payload);
      setResult(prediction);
      await reloadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prediction failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Risk intelligence / explainable baseline"
        title="Flood risk prediction"
        description="A transparent weighted-index assessment across eight environmental, hydrological and urban parameters. Every contribution is shown; an optional classifier can be selected only when a trained artifact exists."
        actions={
          <>
            <Badge tone={ml?.available ? 'ACTIVE' : 'SIMULATED'}>
              {ml?.available ? `ML artifact: ${ml.selected_model}` : 'Scenario engine'}
            </Badge>
            <Button variant="secondary" size="sm" icon={Info} onClick={() => setMethodOpen(true)}>
              Methodology
            </Button>
          </>
        }
      />

      <Alert tone="warning">
        <strong>Academic model notice.</strong> The default engine is a deterministic weighted-index baseline with engineering-assumption weights, not a
        validated flood forecast. A trained classifier can be selected below when an artifact exists; it is trained on observed NYC FloodNet detections
        with ERA5-Land weather features, its metrics are real but modest, and they are never an operational flood-forecast claim.
      </Alert>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        <Panel
          title="Assessment inputs"
          subtitle="Station context can prefill observed telemetry; all values remain editable"
          action={
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Select value={engine} onChange={(event) => setEngine(event.target.value as 'baseline' | 'ml')} className="h-8 max-w-[150px] text-[10px]">
                <option value="baseline">Baseline engine</option>
                <option value="ml" disabled={!ml?.available}>ML classifier</option>
              </Select>
              <Select value={stationId} onChange={(event) => setStationId(event.target.value)} className="h-8 max-w-[200px] text-[10px]">
                <option value="">No station context</option>
                {stations.map((station) => (
                  <option key={station.id} value={station.id}>
                    {station.code} — {station.name}
                  </option>
                ))}
              </Select>
            </div>
          }
        >
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {fieldMeta.slice(0, 6).map((field) => (
                <Field key={field.key} label={`${field.label} (${field.unit})`} hint={field.hint}>
                  <div className="flex items-center gap-2">
                    <field.icon size={13} className="shrink-0 text-slate-500" />
                    <Input
                      type="number"
                      min={field.min}
                      max={field.max}
                      step={field.step}
                      value={form[field.key]}
                      onChange={(event) => setForm({ ...form, [field.key]: Number(event.target.value) })}
                      className="h-9"
                    />
                  </div>
                </Field>
              ))}
            </div>

            <div className="grid gap-4 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">Drainage capacity</span>
                  <span className="font-mono text-cyan-300">{form.drainage_capacity_index}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={form.drainage_capacity_index}
                  onChange={(event) => setForm({ ...form, drainage_capacity_index: Number(event.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-navy-700 accent-cyan-400"
                  aria-label="Drainage capacity index"
                />
                <div className="mt-1 flex justify-between text-[8px] text-slate-600"><span>Poor</span><span>Excellent</span></div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <span className="font-semibold uppercase tracking-wider text-slate-400">Land-use runoff</span>
                  <span className="font-mono text-cyan-300">{form.land_use_runoff_coefficient.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  value={form.land_use_runoff_coefficient}
                  onChange={(event) => setForm({ ...form, land_use_runoff_coefficient: Number(event.target.value) })}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-navy-700 accent-cyan-400"
                  aria-label="Land use runoff coefficient"
                />
                <div className="mt-1 flex justify-between text-[8px] text-slate-600"><span>Permeable</span><span>Impervious</span></div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Alert stage (m)"><Input type="number" step="0.01" value={form.alert_stage_m} onChange={(event) => setForm({ ...form, alert_stage_m: Number(event.target.value) })} /></Field>
              <Field label="Flood stage (m)"><Input type="number" step="0.01" value={form.flood_stage_m} onChange={(event) => setForm({ ...form, flood_stage_m: Number(event.target.value) })} /></Field>
              <Field label="Major flood stage (m)"><Input type="number" step="0.01" value={form.major_flood_stage_m} onChange={(event) => setForm({ ...form, major_flood_stage_m: Number(event.target.value) })} /></Field>
            </div>

            {error && <Alert tone="error">{error}</Alert>}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
              <p className="text-[9px] text-slate-500">
                {user ? `Authenticated as ${user.full_name} · result will be stored in prediction history.` : 'Sign-in required to persist the assessment.'}
              </p>
              <Button type="submit" loading={loading} icon={Play}>
                Run risk assessment
              </Button>
            </div>
          </form>
        </Panel>

        <div className="space-y-4">
          <Panel title="Assessment result" subtitle="Risk score, category and provenance">
            {!result ? (
              <EmptyState
                title="No assessment run yet"
                detail="Configure inputs and run the explainable model. Results are stored as SCENARIO records."
                icon={BrainCircuit}
              />
            ) : (
              <div>
                <RiskGauge score={result.risk_score} category={result.risk_category} />
                <LevelStrip level={result.risk_category} />
                <p className="mt-2 text-center text-[8px] uppercase tracking-[0.16em] text-slate-500">
                  {result.model ? 'ML-inferred classification' : 'Scenario assessment'} · {result.created_at ? formatDate(result.created_at) : 'timestamp unavailable'} · {result.model ? 'observed-data artifact' : 'not a trained model'}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Engine</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-300">{result.engine}</p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Provenance</p>
                    <div className="mt-0.5"><Badge tone="SIMULATED">{result.data_provenance}</Badge></div>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Prediction ID</p>
                    <p className="mt-0.5 font-mono text-[10px] text-slate-300">{result.prediction_id ?? 'Not stored'}</p>
                  </div>
                  <div className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-3 py-2">
                    <p className="text-[8px] uppercase tracking-wider text-slate-500">Created</p>
                    <p className="mt-0.5 text-[10px] text-slate-300">{result.created_at ? formatDate(result.created_at) : 'Not stored'}</p>
                  </div>
                </div>
                {result.model && (
                  <div className="mt-3 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.04] px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-cyan-300">Classifier probabilities</p>
                      <Badge tone={result.model.synthetic ? 'MAINTENANCE' : 'ACTIVE'}>
                        {result.model.synthetic ? 'Synthetic training data' : 'External dataset'}
                      </Badge>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {Object.entries(result.model.probabilities).map(([label, probability]) => (
                        <div key={label} className="flex items-center gap-2 text-[9px]">
                          <span className="w-16 shrink-0 uppercase tracking-wider text-slate-400">{label}</span>
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                            <div className="h-full rounded-full bg-cyan-400" style={{ width: `${probability * 100}%` }} />
                          </div>
                          <span className="w-10 text-right font-mono text-slate-400">{(probability * 100).toFixed(1)}%</span>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[8px] leading-relaxed text-slate-500">
                      Model {result.model.model} · provenance {result.model.dataset_provenance}. {result.model.warning}
                    </p>
                  </div>
                )}
                <p className="mt-3 rounded-md border border-orange-500/15 bg-orange-500/[0.04] px-2.5 py-2 text-[9px] leading-relaxed text-orange-300/80">
                  {result.disclaimer}
                </p>
              </div>
            )}
          </Panel>

          {result && (
            <Panel title="Affected candidate zones" subtitle="Proximity + stored risk-tier heuristic — not hydraulic routing">
              <div className="space-y-1.5">
                {result.affected_zones.length === 0 && <p className="py-4 text-center text-xs text-slate-500">No candidate zones selected.</p>}
                {result.affected_zones.map((zone) => (
                  <div key={zone.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.018] px-2.5 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-medium text-slate-200">{zone.name}</p>
                      <p className="text-[9px] text-slate-500">{zone.code} · pop. {zone.population.toLocaleString('en-IN')}{zone.distance_km !== null ? ` · ${zone.distance_km} km` : ''}</p>
                    </div>
                    <RiskBadge level={zone.risk_level} />
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      </div>

      {result && <ClassificationRationale result={result} thresholds={methodology?.thresholds} />}

      {result && (
        <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
          <Panel title="Factor contribution breakdown" subtitle="Points contributed to the 0–100 weighted score" action={<Badge tone="SIMULATED">Explainable</Badge>}>
            <div className="space-y-2.5">
              {result.factors.map((factor) => (
                <div key={factor.key}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-slate-300">{factor.label}</span>
                    <span className="font-mono text-slate-400">
                      {formatNumber(factor.raw_value, factor.raw_value < 1 ? 2 : 1)} {factor.unit}
                      <span className="ml-2 text-cyan-400">+{formatNumber(factor.contribution)} pts</span>
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, (factor.contribution / 25) * 100)}%`, background: riskColor[result.risk_category] }}
                    />
                  </div>
                  <p className="mt-0.5 text-[8px] text-slate-600">weight {factor.weight.toFixed(2)} · normalized {factor.normalized.toFixed(3)} · {factor.description}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Recommended preparedness actions" subtitle="Baseline guidance generated from category and triggered factors">
            <div className="space-y-2">
              {result.actions.map((action, index) => (
                <div key={action} className="flex items-start gap-2">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-cyan-500/25 bg-cyan-500/10 font-mono text-[8px] text-cyan-300">
                    {index + 1}
                  </span>
                  <p className="text-[11px] leading-relaxed text-slate-300">{action}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2.5">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-cyan-500" />
              <p className="text-[9px] leading-relaxed text-slate-500">
                Actions are preparedness prompts for the academic prototype. They are not dispatch orders or official public instructions.
              </p>
            </div>
          </Panel>
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Prediction history" subtitle={user ? 'Persisted assessments from PostgreSQL' : 'Sign in to view prediction history'} noPadding>
          {!user ? (
            <EmptyState title="Authentication required" detail="Public users can run and view a single assessment after signing in with a demo account." icon={ShieldCheck} />
          ) : historyLoading && !history ? (
            <LoadingPanel label="Loading prediction history" />
          ) : historyError ? (
            <EmptyState title="Prediction history unavailable" detail={historyError} icon={AlertTriangle} />
          ) : !history || history.total === 0 ? (
            <EmptyState title="No stored predictions" detail="Run an assessment to create the first database record." icon={Target} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table min-w-[520px]">
                <thead><tr><th>Time</th><th>Score</th><th>Category</th><th>Engine</th><th>By</th></tr></thead>
                <tbody>
                  {history.items.map((item) => (
                    <tr key={item.id}>
                      <td className="text-[10px] text-slate-500">{formatDate(item.created_at)}</td>
                      <td className="font-mono text-slate-200">{formatNumber(item.risk_score)}</td>
                      <td><RiskBadge level={item.risk_category} /></td>
                      <td className="font-mono text-[9px] text-slate-500">{item.engine}</td>
                      <td className="text-[10px] text-slate-400">{item.created_by ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Model transparency" subtitle={methodology?.type ?? 'Loading methodology'}>
          {methodologyError ? (
            <EmptyState title="Methodology unavailable" detail={methodologyError} icon={AlertTriangle} />
          ) : !methodology ? (
            <LoadingPanel label="Loading methodology" className="min-h-32" />
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(methodology.weights).map(([key, weight]) => (
                  <div key={key} className="rounded-md border border-white/[0.05] bg-white/[0.015] px-2 py-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] capitalize text-slate-400">{key.replaceAll('_', ' ')}</span>
                      <span className="font-mono text-[9px] text-cyan-300">{weight.toFixed(2)}</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/5">
                      <div className="h-full rounded-full bg-cyan-500/70" style={{ width: `${weight * 100 * 3}%` }} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {Object.entries(methodology.thresholds).map(([level, range]) => (
                  <div key={level} className="rounded-md border border-white/[0.05] bg-white/[0.015] px-1.5 py-1.5 text-center">
                    <p className="text-[8px] font-semibold uppercase tracking-wider" style={{ color: riskColor[level as RiskLevel] }}>{level}</p>
                    <p className="mt-0.5 font-mono text-[9px] text-slate-400">{range.min}–{range.max}</p>
                  </div>
                ))}
              </div>
              <DataRow label="Engine" value={<span className="font-mono text-[10px]">{methodology.version}</span>} />
              <DataRow
                label="ML status"
                value={
                  <Badge tone={ml?.available ? 'ACTIVE' : 'MAINTENANCE'}>
                    {ml?.available ? ml.selected_model ?? 'Artifact loaded' : 'No artifact loaded'}
                  </Badge>
                }
              />
              <button type="button" onClick={() => setMethodOpen(true)} className="text-[10px] font-medium text-cyan-400 hover:text-cyan-300">
                Read full limitations and ML status →
              </button>
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="Optional classifier status"
        subtitle="Real training metrics from the artifact directory — never an operational validation claim"
        action={
          <Badge tone={ml?.available ? 'ACTIVE' : 'NOT_CONFIGURED'}>
            {ml?.available ? 'Artifact available' : 'Baseline only'}
          </Badge>
        }
      >
        {!ml ? (
          <LoadingPanel label="Reading ML registry" className="min-h-24" />
        ) : !ml.available ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-200">No trained artifact is loaded</p>
              <p className="text-[10px] leading-relaxed text-slate-400">
                The deterministic weighted engine remains active. To enable the optional classifier, run the training pipeline documented in
                <code className="font-mono text-cyan-300"> backend/ml/</code> and restart the API.
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
              <p className="text-[8px] uppercase tracking-wider text-slate-500">Artifact directory</p>
              <p className="mt-0.5 break-all font-mono text-[9px] text-slate-400">{ml.artifacts_dir}</p>
              <p className="mt-1 text-[9px] leading-relaxed text-slate-500">{ml.reason ?? ml.note}</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                <p className="text-[8px] uppercase tracking-wider text-slate-500">Selected model</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-200">{ml.selected_model}</p>
              </div>
              <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                <p className="text-[8px] uppercase tracking-wider text-slate-500">Dataset provenance</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-200">{ml.dataset?.provenance ?? 'UNKNOWN'}</p>
              </div>
              <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                <p className="text-[8px] uppercase tracking-wider text-slate-500">Training rows</p>
                <p className="mt-0.5 font-mono text-[10px] text-slate-200">{ml.dataset?.rows ?? '—'}</p>
              </div>
              <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                <p className="text-[8px] uppercase tracking-wider text-slate-500">Trained at</p>
                <p className="mt-0.5 text-[10px] text-slate-200">{ml.trained_at ? new Date(ml.trained_at).toLocaleString('en-IN') : '—'}</p>
              </div>
            </div>

            {ml.models && ml.models.length > 0 && (
              <div className="overflow-x-auto">
                <table className="data-table min-w-[560px]">
                  <thead>
                    <tr><th>Model</th><th>CV F1 (macro)</th><th>Holdout accuracy</th><th>Holdout F1</th><th>Role</th></tr>
                  </thead>
                  <tbody>
                    {ml.models.map((model) => (
                      <tr key={model.model_name}>
                        <td className="font-mono text-[10px] text-slate-200">{model.model_name}</td>
                        <td className="font-mono text-slate-300">{model.cv_f1_macro_mean?.toFixed(4) ?? '—'}</td>
                        <td className="font-mono text-slate-300">{model.holdout.accuracy?.toFixed(4) ?? '—'}</td>
                        <td className="font-mono text-slate-300">{model.holdout.f1_macro?.toFixed(4) ?? '—'}</td>
                        <td className="text-[9px] text-slate-500">{model.model_name === ml.selected_model ? 'Selected via CV' : 'Candidate'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="rounded-lg border border-orange-500/20 bg-orange-500/[0.04] px-3 py-2">
              <p className="text-[9px] font-semibold uppercase tracking-wider text-orange-400">Evaluation warning</p>
              <p className="mt-0.5 text-[9px] leading-relaxed text-orange-200/80">{ml.warning ?? ml.note}</p>
            </div>
            {ml.limitations && ml.limitations.length > 0 && (
              <ul className="space-y-1">
                {ml.limitations.map((limitation) => (
                  <li key={limitation} className="flex gap-2 text-[9px] leading-relaxed text-slate-500">
                    <AlertTriangle size={10} className="mt-0.5 shrink-0 text-orange-400" />
                    {limitation}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>

      <Modal
        open={methodOpen}
        onClose={() => setMethodOpen(false)}
        title="Risk methodology & limitations"
        subtitle="Transparent baseline for an academic flood-risk prototype"
        size="lg"
      >
        {!methodology ? (
          <LoadingPanel label="Loading methodology" />
        ) : (
          <div className="space-y-4">
            <Alert tone="warning">{methodology.ml_status}</Alert>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">Weights</h4>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(methodology.weights).map(([key, weight]) => (
                  <div key={key} className="flex items-center justify-between rounded-md bg-white/[0.02] px-2.5 py-1.5 text-[10px]">
                    <span className="capitalize text-slate-400">{key.replaceAll('_', ' ')}</span>
                    <span className="font-mono text-cyan-300">{weight.toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">Normalization rules</h4>
              <div className="space-y-1">
                {Object.entries(methodology.normalization).map(([key, rule]) => (
                  <div key={key} className="flex flex-col gap-0.5 rounded-md border border-white/[0.04] px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between">
                    <span className="text-[10px] capitalize text-slate-400">{key.replaceAll('_', ' ')}</span>
                    <span className="font-mono text-[9px] text-slate-500">{rule}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">Limitations</h4>
              <ul className="space-y-1.5">
                {methodology.limitations.map((limitation) => (
                  <li key={limitation} className="flex gap-2 text-[11px] leading-relaxed text-slate-400">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0 text-orange-400" />
                    {limitation}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.04] px-3 py-2.5">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-cyan-400" />
              <p className="text-[10px] leading-relaxed text-slate-400">
                Implemented honestly: the production engine is an explainable weighted index. The Scikit-learn pipeline under
                <span className="font-mono text-cyan-300"> backend/ml/ </span> can train on a future labelled dataset and reports real
                evaluation metrics only when run.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
