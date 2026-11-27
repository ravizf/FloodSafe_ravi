import {
  ArrowDown,
  BrainCircuit,
  CheckCircle2,
  Code2,
  Construction,
  Cpu,
  Database,
  FileCode2,
  FlaskConical,
  GitBranch,
  Layers,
  LayoutDashboard,
  Lock,
  Network,
  Plug,
  Radio,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useApi } from '@/hooks/useApi';
import { Alert, Badge, LoadingPanel, PageHeader, Panel } from '@/components/ui';
import { cn } from '@/utils/cn';
import { formatNumber } from '@/utils/format';
import type { Health, Methodology } from '@/types';

interface SystemInfo {
  name: string;
  subtitle: string;
  version: string;
  environment: string;
  prediction_engine: string;
  simulation_engine: string;
  ml_status: string;
  geospatial_storage: string;
  implemented: string[];
  simulated: string[];
  not_configured?: string[];
  future_scope?: string[];
  disclaimer: string;
  postgis: boolean;
  spatial_storage_mode?: string;
}

const layers = [
  {
    title: 'Presentation layer',
    subtitle: 'React 18 · TypeScript · Vite · Tailwind CSS',
    icon: LayoutDashboard,
    tone: 'border-cyan-500/25 bg-cyan-500/[0.05]',
    iconTone: 'bg-cyan-500/10 text-cyan-300',
    items: ['Ten operational pages', 'Leaflet tactical GIS map', 'Recharts telemetry analytics', 'JWT-aware UI with role gating'],
    tag: 'IMPLEMENTED',
  },
  {
    title: 'API layer',
    subtitle: 'FastAPI · Pydantic · SQLAlchemy · REST',
    icon: Server,
    tone: 'border-blue-500/25 bg-blue-500/[0.05]',
    iconTone: 'bg-blue-500/10 text-blue-300',
    items: ['Typed request / response schemas', 'JWT authentication and RBAC', 'Dashboard aggregation endpoints', 'GeoJSON feature collection endpoint'],
    tag: 'IMPLEMENTED',
  },
  {
    title: 'Intelligence layer',
    subtitle: 'Explainable weighted index · scenario hydrology',
    icon: BrainCircuit,
    tone: 'border-violet-500/25 bg-violet-500/[0.05]',
    iconTone: 'bg-violet-500/10 text-violet-300',
    items: ['Eight-factor weighted risk score', 'Per-factor contribution breakdown', 'Optional trained Scikit-learn classifier', 'Model card with real evaluation metrics'],
    tag: 'MIXED',
  },
  {
    title: 'Data layer',
    subtitle: 'PostgreSQL 16 · Alembic · GeoJSON / optional PostGIS',
    icon: Database,
    tone: 'border-orange-500/25 bg-orange-500/[0.05]',
    iconTone: 'bg-orange-500/10 text-orange-300',
    items: ['Relational schema with additive migrations', 'Synthetic demo seed dataset', 'PostGIS 3.7 spatial layer with GeoJSON fallback', 'Guarded PostGIS provisioning'],
    tag: 'IMPLEMENTED',
  },
  {
    title: 'Integration layer',
    subtitle: 'Keyless public providers and explicit stubs',
    icon: Plug,
    tone: 'border-slate-500/25 bg-slate-500/[0.05]',
    iconTone: 'bg-slate-500/10 text-slate-300',
    items: ['Open-Meteo weather and rainfall', 'NASA POWER and GIBS metadata', 'USGS gauge observations', 'DEM / urban GIS / historical flood stubs'],
    tag: 'MIXED',
  },
];

const statusRows = [
  { area: 'Authentication and roles', status: 'IMPLEMENTED', detail: 'bcrypt hashing, JWT bearer tokens, refresh rotation with reuse detection, lockout and rate limiting.' },
  { area: 'Station telemetry and CRUD', status: 'IMPLEMENTED', detail: 'Stations, readings, rainfall records, filtering, CSV export and manual entry.' },
  { area: 'Command dashboard', status: 'IMPLEMENTED', detail: 'Live aggregates from PostgreSQL with Recharts series and KPI cards.' },
  { area: 'Tactical GIS map', status: 'IMPLEMENTED', detail: 'Leaflet map plus bbox / radius / nearest spatial queries with PostGIS or GeoJSON predicates.' },
  { area: 'Explainable risk prediction', status: 'IMPLEMENTED', detail: 'Deterministic weighted index with factor contributions, thresholds and actions.' },
  { area: 'Surge scenario simulator', status: 'IMPLEMENTED', detail: 'Conceptual water balance, hourly timeline, stored scenario runs.' },
  { area: 'Emergency operations', status: 'IMPLEMENTED', detail: 'Incidents, persisted checklists, shelters, units and evacuation routes.' },
  { area: 'CAP-inspired advisories', status: 'IMPLEMENTED', detail: 'Bilingual messages, acknowledgement, CAP XML preview and sandbox dispatch.' },
  { area: 'Community reporting', status: 'IMPLEMENTED', detail: 'Public submissions with responder verification workflow.' },
  { area: 'IoT ingestion', status: 'IMPLEMENTED', detail: 'Shared-key or ADMIN/RESPONDER batches with SHA-256 idempotency receipts and validation.' },
  { area: 'Live provider adapters', status: 'IMPLEMENTED', detail: 'Keyless Open-Meteo, NASA POWER, NASA GIBS metadata and USGS gauge calls; outcomes recorded per run.' },
  { area: 'PostGIS spatial SQL', status: 'IMPLEMENTED', detail: 'Verified on a local PostGIS 3.7 cluster with geometry columns, GiST indexes, sync triggers and native ST_* queries; the API falls back to GeoJSON when the extension is absent.' },
  { area: 'Trained ML classifier', status: 'IMPLEMENTED', detail: 'Trained on observed NYC FloodNet labels and ERA5-Land features; temporal-holdout macro F1 is about 0.30, so it is not a validated flood forecast.' },
  { area: 'Notification delivery', status: 'SANDBOX', detail: 'Email is written to a local outbox and SMS to a mock sink; live SMTP needs explicit opt-in.' },
  { area: 'Operational alert distribution', status: 'FUTURE', detail: 'No cell-broadcast or authority-grade gateway is connected.' },
];

const statusTone: Record<string, string> = {
  IMPLEMENTED: 'bg-green-500/10 text-green-400 ring-green-500/30',
  VERIFIED: 'bg-green-500/10 text-green-400 ring-green-500/30',
  FALLBACK: 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
  SANDBOX: 'bg-violet-500/10 text-violet-300 ring-violet-500/30',
  SIMULATED: 'bg-violet-500/10 text-violet-300 ring-violet-500/30',
  FUTURE: 'bg-slate-500/10 text-slate-400 ring-slate-500/30',
};

export function ArchitecturePage() {
  const { data: info, loading: infoLoading, error: infoError } = useApi<SystemInfo>('/system/info');
  const { data: methodology } = useApi<Methodology>('/predictions/methodology');
  const { data: health } = useApi<Health>('/health');

  if (infoLoading && !info) return <LoadingPanel label="Loading system architecture" className="min-h-[60vh]" />;

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="System design / academic documentation"
        title="System architecture"
        description="A transparent view of how FloodSafe is assembled, what is genuinely implemented, what is simulated, and which capabilities remain future scope."
        actions={
          <>
            <Badge tone="SIMULATED" dot>Academic prototype</Badge>
            <Badge>v{info?.version ?? '1.0.0'}</Badge>
          </>
        }
      />

      <Alert tone="warning">
        <strong>Scope statement.</strong> FloodSafe is an academic flood-risk management project. Demonstration data and simulations are used where live
        integrations are unavailable. It is not an operational emergency-warning system.
      </Alert>

      {infoError && (
        <Alert tone="error">
          Live system metadata could not be loaded ({infoError}). Static architecture documentation is still shown below.
        </Alert>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="Layered architecture" subtitle="Top-down request and data flow">
          <div className="space-y-1.5">
            {layers.map((layer, index) => (
              <div key={layer.title}>
                <div className={cn('rounded-lg border p-3', layer.tone)}>
                  <div className="flex items-start gap-2.5">
                    <span className={cn('rounded-lg p-1.5', layer.iconTone)}><layer.icon size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold text-white">{layer.title}</p>
                          <p className="text-[9px] text-slate-400">{layer.subtitle}</p>
                        </div>
                        <span className={cn('rounded px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider ring-1 ring-inset', statusTone[layer.tag === 'MIXED' ? 'SIMULATED' : layer.tag])}>
                          {layer.tag}
                        </span>
                      </div>
                      <div className="mt-2 grid gap-1 sm:grid-cols-2">
                        {layer.items.map((item) => (
                          <span key={item} className="flex items-start gap-1 text-[9px] leading-relaxed text-slate-400">
                            <span className="mt-1.5 h-0.5 w-0.5 shrink-0 rounded-full bg-slate-500" />
                            {item}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
                {index < layers.length - 1 && (
                  <div className="flex justify-center py-0.5 text-slate-600"><ArrowDown size={12} /></div>
                )}
              </div>
            ))}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel title="Runtime status" subtitle="Live service metadata">
            <div className="space-y-1.5">
              {[
                { label: 'Application', value: info?.name ?? '—' },
                { label: 'Version', value: info?.version ?? '—' },
                { label: 'Environment', value: info?.environment ?? '—' },
                { label: 'Database', value: `${health?.database_backend?.toUpperCase() ?? '—'} · ${health?.database ?? '—'}` },
                { label: 'PostGIS', value: health?.postgis ? 'Installed' : 'Fallback (GeoJSON JSON)' },
                { label: 'Prediction engine', value: info?.prediction_engine ?? '—' },
                { label: 'ML artifact', value: info?.ml_status?.startsWith('Trained artifact') ? 'Loaded (optional)' : 'None loaded' },
                { label: 'Simulation engine', value: info?.simulation_engine ?? '—' },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 border-b border-white/[0.05] py-1.5 text-[10px] last:border-0">
                  <span className="text-slate-500">{item.label}</span>
                  <span className="text-right font-mono text-slate-200">{item.value}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.04] px-2.5 py-2">
              <ShieldCheck size={12} className="mt-0.5 shrink-0 text-cyan-400" />
              <p className="text-[9px] leading-relaxed text-cyan-200/75">{info?.geospatial_storage}</p>
            </div>
          </Panel>

          <Panel title="Security model" subtitle="Demonstration-grade controls">
            <div className="space-y-2">
              {[
                { icon: Lock, title: 'Password hashing', text: 'Direct bcrypt hashing; plaintext passwords are never stored.' },
                { icon: GitBranch, title: 'Role-based access', text: 'Readers are public; writes require admin or responder roles.' },
                { icon: FileCode2, title: 'Session security', text: 'Hashed refresh tokens rotate on use; replay revokes the whole token family.' },
                { icon: ShieldCheck, title: 'Abuse controls', text: 'Login lockout, failure-based auth limits and explicit CORS origins.' },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-2.5">
                  <item.icon size={13} className="mt-0.5 shrink-0 text-slate-500" />
                  <div>
                    <p className="text-[10px] font-medium text-slate-200">{item.title}</p>
                    <p className="text-[9px] leading-relaxed text-slate-500">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 rounded-md border border-orange-500/15 bg-orange-500/[0.04] px-2.5 py-2 text-[9px] leading-relaxed text-orange-200/75">
              Remaining production gaps: the in-process rate limiter is not shared across replicas, and there is no external identity provider or MFA. The JWT
              secret must come from the environment and CORS origins are explicit; review both before any real deployment.
            </p>
          </Panel>
        </div>
      </div>

      <Panel title="Implementation status matrix" subtitle="No feature is described as operational when it is not">
        <div className="overflow-x-auto">
          <table className="data-table min-w-[720px]">
            <thead><tr><th>Capability</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              {statusRows.map((row) => (
                <tr key={row.area}>
                  <td className="font-medium text-slate-200">{row.area}</td>
                  <td><span className={cn('rounded px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider ring-1 ring-inset', statusTone[row.status])}>{row.status}</span></td>
                  <td className="max-w-[520px] text-[10px] leading-relaxed text-slate-400">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title="Explainable risk methodology"
          subtitle={methodology ? `${methodology.name} · v${methodology.version}` : 'Loading methodology'}
        >
          {methodology ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-violet-500/15 bg-violet-500/[0.04] px-3 py-2">
                <p className="text-[9px] uppercase tracking-wider text-violet-300">Model type</p>
                <p className="mt-0.5 text-[10px] text-slate-300">{methodology.type}</p>
              </div>
              <div>
                <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300"><Layers size={12} /> Factor weights</p>
                <div className="space-y-1.5">
                  {Object.entries(methodology.weights).map(([key, weight]) => (
                    <div key={key}>
                      <div className="flex items-center justify-between text-[9px]">
                        <span className="text-slate-400">{key.replace(/_/g, ' ')}</span>
                        <span className="font-mono text-slate-500">{(weight * 100).toFixed(0)}%</span>
                      </div>
                      <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full rounded-full bg-violet-400" style={{ width: `${weight * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-300"><Cpu size={12} /> Risk thresholds</p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {Object.entries(methodology.thresholds).map(([level, bounds]) => (
                    <div key={level} className="rounded-md border border-white/[0.05] bg-white/[0.015] px-2 py-1.5">
                      <p className="text-[8px] uppercase tracking-wider text-slate-500">{level}</p>
                      <p className="font-mono text-[10px] text-slate-200">{formatNumber(bounds.min, 0)}–{formatNumber(bounds.max, 0)}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-orange-500/15 bg-orange-500/[0.04] px-3 py-2">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-orange-400">ML status</p>
                <p className="mt-0.5 text-[9px] leading-relaxed text-orange-200/80">{methodology.ml_status}</p>
              </div>
            </div>
          ) : (
            <LoadingPanel label="Loading methodology" />
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="Data flow" subtitle="From synthetic source to decision support">
            <div className="space-y-1">
              {[
                { label: 'Simulated sensors / manual entry', detail: 'Every row carries an explicit provenance label', icon: Radio },
                { label: 'SQLAlchemy persistence', detail: 'PostgreSQL 16 relational schema with Alembic migrations', icon: Database },
                { label: 'Aggregation and scoring services', detail: 'Dashboard KPIs, weighted risk index, scenario timeline', icon: BrainCircuit },
                { label: 'REST API serialisation', detail: 'Pydantic response models with consistent field naming', icon: Server },
                { label: 'React command interface', detail: 'Dashboard, GIS, telemetry, prediction, response and public pages', icon: LayoutDashboard },
              ].map((step, index) => (
                <div key={step.label}>
                  <div className="flex items-start gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                    <span className="rounded-md bg-white/[0.04] p-1 text-cyan-400"><step.icon size={11} /></span>
                    <div>
                      <p className="text-[10px] font-medium text-slate-200">{step.label}</p>
                      <p className="text-[9px] text-slate-500">{step.detail}</p>
                    </div>
                  </div>
                  {index < 4 && <div className="flex justify-center py-0.5 text-slate-700"><ArrowDown size={10} /></div>}
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Honest labelling" subtitle="How the three status classes are used">
            <div className="space-y-2">
              {[
                { icon: CheckCircle2, label: 'IMPLEMENTED', tone: 'text-green-400', text: 'Real code, real database persistence and automated tests.' },
                { icon: FlaskConical, label: 'SIMULATED', tone: 'text-violet-400', text: 'Synthetic data or conceptual models, clearly labelled in the interface.' },
                { icon: Construction, label: 'NOT CONFIGURED', tone: 'text-orange-400', text: 'Requires credentials, data or infrastructure that is not present.' },
              ].map((item) => (
                <div key={item.label} className="flex items-start gap-2.5">
                  <item.icon size={13} className={cn('mt-0.5 shrink-0', item.tone)} />
                  <div>
                    <p className={cn('text-[10px] font-semibold uppercase tracking-wider', item.tone)}>{item.label}</p>
                    <p className="text-[9px] leading-relaxed text-slate-500">{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {info && (
        <div className="grid gap-4 xl:grid-cols-3">
          {[
            { title: 'Implemented', items: info.implemented, icon: CheckCircle2, tone: 'text-green-400', border: 'border-green-500/15' },
            { title: 'Simulated', items: info.simulated, icon: FlaskConical, tone: 'text-violet-400', border: 'border-violet-500/15' },
            { title: 'Not configured', items: info.not_configured ?? info.future_scope ?? [], icon: Construction, tone: 'text-orange-400', border: 'border-orange-500/15' },
          ].map((group) => (
            <Panel key={group.title} title={group.title} subtitle="Served by /system/info">
              <div className={cn('space-y-1.5 rounded-lg border p-2.5', group.border)}>
                {group.items.map((item) => (
                  <p key={item} className="flex items-start gap-1.5 text-[9px] leading-relaxed text-slate-400">
                    <group.icon size={10} className={cn('mt-0.5 shrink-0', group.tone)} />
                    {item}
                  </p>
                ))}
              </div>
            </Panel>
          ))}
        </div>
      )}

      <Panel title="Technology stack" subtitle="Selected for an auditable academic implementation">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { title: 'Frontend', items: ['React 18', 'TypeScript', 'Vite', 'Tailwind CSS', 'Leaflet', 'Recharts'], icon: Code2 },
            { title: 'Backend', items: ['Python 3', 'FastAPI', 'Pydantic v2', 'SQLAlchemy 2', 'Uvicorn'], icon: Server },
            { title: 'Data', items: ['PostgreSQL 16', 'Alembic', 'GeoJSON JSON columns', 'Optional PostGIS'], icon: Database },
            { title: 'Quality', items: ['Pytest backend suite', 'Vitest frontend suite', 'TypeScript strict mode', 'Production build check'], icon: Network },
          ].map((stack) => (
            <div key={stack.title} className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-400"><stack.icon size={12} /> {stack.title}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {stack.items.map((item) => <Badge key={item}>{item}</Badge>)}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
