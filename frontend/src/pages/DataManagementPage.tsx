import { useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Cloud,
  CloudSun,
  Database,
  Download,
  HardDrive,
  History,
  Map as MapIcon,
  Mountain,
  Radio,
  RefreshCw,
  Satellite,
  Server,
  ShieldCheck,
  Waves,
  Zap,
} from 'lucide-react';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { api, downloadReadingsCsv } from '@/services/api';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  LoadingPanel,
  PageHeader,
  Panel,
  Select,
  StatCard,
} from '@/components/ui';
import { cn } from '@/utils/cn';
import { downloadBlob, formatNumber, statusStyle } from '@/utils/format';
import type { DataSource, DataSourceHealthItem, DataStats, Health, IngestStatus, Page, SourceHealth, Station } from '@/types';

interface SourceList {
  items: DataSource[];
  note: string;
}

const categoryIcon: Record<string, typeof Database> = {
  'IoT water-level sensors': Waves,
  'Weather API': Cloud,
  'Satellite rainfall': Satellite,
  'Digital Elevation Model': Mountain,
  'Historical flood dataset': History,
  'Urban GIS': MapIcon,
};

export function DataManagementPage() {
  const { user, openLogin } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [stationId, setStationId] = useState('');

  const { data: sources, loading: sourcesLoading, error: sourcesError, reload: reloadSources } = useApi<SourceList>('/data-sources');
  const { data: stats, loading: statsLoading, error: statsError, reload: reloadStats } = useApi<DataStats>('/data-management/stats');
  const { data: health, reload: reloadHealth } = useApi<Health>('/health');
  const { data: stations } = useApi<Page<Station>>('/stations');
  const { data: providerHealth, reload: reloadProviderHealth } = useApi<SourceHealth>('/data-sources/health');
  const { data: ingest } = useApi<IngestStatus>('/ingest/status');

  const canWrite = user?.role === 'ADMIN' || user?.role === 'RESPONDER';

  const runSync = async () => {
    if (!user) {
      openLogin();
      return;
    }
    if (!canWrite) {
      setNotice({ tone: 'error', text: 'Viewer accounts cannot trigger data-source adapters.' });
      return;
    }
    setBusy('sync');
    setNotice(null);
    try {
      const params = new URLSearchParams({ count: '2' });
      if (stationId) params.set('station_id', stationId);
      const result = await api.post<{ created: number; note?: string; provenance?: string }>(
        `/data-sources/simulated-sensors/sync?${params.toString()}`,
      );
      await Promise.all([reloadStats(), reloadHealth()]);
      setNotice({
        tone: 'success',
        text: `${result.created} synthetic reading${result.created === 1 ? '' : 's'} generated. Provenance: ${result.provenance ?? 'SIMULATED'}.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Synchronisation failed' });
    } finally {
      setBusy(null);
    }
  };

  const runAdapter = async (source: DataSource) => {
    if (!user) {
      openLogin();
      return;
    }
    if (!canWrite) {
      setNotice({ tone: 'error', text: 'Viewer accounts cannot trigger external adapters.' });
      return;
    }
    setBusy(`sync-${source.id}`);
    setNotice(null);
    try {
      const params = new URLSearchParams();
      if (stationId) params.set('station_id', stationId);
      if (source.id === 'nasa-power') params.set('days', '7');
      if (source.id === 'usgs-nwis') params.set('site_id', '01646500');
      const query = params.toString();
      const result = await api.post<{ created: number; note?: string; provenance?: string; status?: string; error?: string }>(
        `/data-sources/${source.id}/sync${query ? `?${query}` : ''}`,
      );
      await Promise.all([reloadStats(), reloadHealth(), reloadProviderHealth()]);
      if (result.error) {
        setNotice({ tone: 'error', text: `${source.name}: ${result.error}` });
        return;
      }
      setNotice({
        tone: 'success',
        text: `${source.name} responded. ${result.created ?? 0} record${result.created === 1 ? '' : 's'} imported. Provenance: ${result.provenance ?? 'LIVE'}.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : `${source.name} synchronisation failed` });
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    setBusy('export');
    setNotice(null);
    try {
      const blob = await downloadReadingsCsv(stationId ? Number(stationId) : undefined, 24);
      downloadBlob(blob, 'floodsafe-readings.csv');
      setNotice({ tone: 'success', text: 'CSV export generated from the last 24 hours of stored readings.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'CSV export failed' });
    } finally {
      setBusy(null);
    }
  };

  const readingSources = stats?.reading_sources ?? {};
  const totalReadings = Object.values(readingSources).reduce((sum, count) => sum + count, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Data provenance / integration readiness"
        title="Data management"
        description="Inspect database volume, adapter readiness and geospatial storage. Simulated telemetry, keyless live weather, rainfall, satellite metadata and USGS gauge adapters are implemented; DEM, municipal GIS and labelled historical flood data remain explicit stubs."
        actions={
          <>
            <Badge tone="SIMULATED" dot>Synthetic + live capable</Badge>
            <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => void Promise.all([reloadStats(), reloadSources(), reloadHealth(), reloadProviderHealth()])}>
              Refresh
            </Button>
          </>
        }
      />

      {notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <Alert tone="info">
        <strong>Provenance rule.</strong> Demonstration telemetry is generated locally and marked <code className="font-mono">source=SIMULATED</code>.
        Imported provider rainfall is marked <code className="font-mono">source=IMPORTED</code> with the provider name. Forecast or reanalysis rain is never
        described as observed gauge telemetry. DEM, municipal GIS and historical labelled flood data are not connected.
      </Alert>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Monitoring stations" value={stats?.stations ?? '—'} icon={Server} tone="cyan" detail="Configured sensor sites" />
        <StatCard label="Sensor readings" value={formatNumber(stats?.sensor_readings ?? null, 0)} icon={Database} tone="blue" detail={`${formatNumber(stats?.rainfall_records ?? null, 0)} rainfall records`} />
        <StatCard label="Predictions stored" value={stats?.predictions ?? '—'} icon={Zap} tone="violet" detail={`${stats?.simulations ?? 0} scenario simulations`} />
        <StatCard label="Community reports" value={stats?.citizen_reports ?? '—'} icon={Boxes} tone="orange" detail="Citizen submissions" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          title="Data-source adapters"
          subtitle="Configured adapters can run; stubs return NOT CONFIGURED"
          action={<Badge tone={health?.postgis ? 'ACTIVE' : 'NOT_CONFIGURED'}>{health?.postgis ? 'PostGIS active' : 'GeoJSON fallback'}</Badge>}
          noPadding
        >
          {sourcesLoading ? (
            <LoadingPanel label="Loading adapters" />
          ) : sourcesError ? (
            <EmptyState title="Adapter registry unavailable" detail={sourcesError} icon={AlertTriangle} />
          ) : (
            <div className="grid gap-px bg-white/[0.05] sm:grid-cols-2">
              {(sources?.items ?? []).map((source) => {
                const Icon = categoryIcon[source.category] ?? Database;
                return (
                  <div key={source.id} className="bg-navy-850/80 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-1.5 text-cyan-400"><Icon size={15} /></span>
                      <Badge className={source.configured ? statusStyle.ACTIVE : statusStyle.NOT_CONFIGURED}>{source.status}</Badge>
                    </div>
                    <h3 className="mt-2 text-[12px] font-semibold text-white">{source.name}</h3>
                    <p className="mt-0.5 text-[9px] uppercase tracking-wider text-slate-500">{source.category}</p>
                    <p className="mt-1.5 text-[10px] leading-relaxed text-slate-400">{source.description}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {source.capabilities.map((capability) => <Badge key={capability}>{capability}</Badge>)}
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-white/[0.06] pt-2">
                      <span className="font-mono text-[8px] uppercase tracking-wider text-slate-500">Provenance: {source.provenance}</span>
                      {source.configured ? (
                        source.enabled === false ? (
                          <span className="text-[8px] uppercase tracking-wider text-slate-600">Disabled by configuration</span>
                        ) : canWrite || !user ? (
                          source.id === 'simulated-sensors' ? (
                            <Button size="sm" variant="outline" icon={Zap} loading={busy === 'sync'} onClick={() => void runSync()}>
                              Generate
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              icon={CloudSun}
                              loading={busy === `sync-${source.id}`}
                              onClick={() => void runAdapter(source)}
                            >
                              Sync
                            </Button>
                          )
                        ) : (
                          <span className="text-[8px] uppercase tracking-wider text-slate-600">Admin / responder only</span>
                        )
                      ) : (
                        <span className="text-[8px] uppercase tracking-wider text-slate-600">Interface stub</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {sources?.note && <p className="border-t border-white/[0.06] px-4 py-3 text-[9px] leading-relaxed text-slate-500">{sources.note}</p>}
        </Panel>

        <div className="space-y-4">
          <Panel title="Data operations" subtitle="Run the simulated generator or export telemetry">
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Target station</span>
                <Select value={stationId} onChange={(event) => setStationId(event.target.value)}>
                  <option value="">All active stations</option>
                  {stations?.items.map((station) => <option key={station.id} value={station.id}>{station.code} · {station.name}</option>)}
                </Select>
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {canWrite || !user ? (
                  <Button icon={Zap} loading={busy === 'sync'} onClick={() => void runSync()}>Generate readings</Button>
                ) : (
                  <Button icon={Zap} disabled title="Admin or responder role required">Generate readings</Button>
                )}
                <Button variant="outline" icon={Download} loading={busy === 'export'} onClick={() => void exportCsv()}>Export CSV</Button>
              </div>
              <p className="text-[9px] leading-relaxed text-slate-500">
                Generation writes two synthetic 15-minute readings per active station and is role-protected. CSV export includes the last 24 hours and every
                row retains its source label.
              </p>
              {!user && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.04] px-2.5 py-2">
                  <span className="text-[9px] text-cyan-200/80">Sign in to run the generator.</span>
                  <Button size="sm" variant="outline" onClick={openLogin}>Sign in</Button>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Reading provenance" subtitle="Stored rows by source label">
            {statsLoading ? (
              <LoadingPanel label="Loading provenance" />
            ) : statsError ? (
              <EmptyState title="Statistics unavailable" detail={statsError} icon={AlertTriangle} />
            ) : totalReadings === 0 ? (
              <EmptyState title="No readings stored" detail="Run the simulated generator to create demonstration telemetry." icon={Database} />
            ) : (
              <div className="space-y-2.5">
                {Object.entries(readingSources).map(([source, count]) => (
                  <div key={source}>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <span className={cn('h-1.5 w-1.5 rounded-full', source === 'SIMULATED' ? 'bg-violet-400' : source === 'MANUAL' ? 'bg-cyan-400' : 'bg-orange-400')} />
                        {source}
                      </span>
                      <span className="font-mono text-slate-500">{formatNumber(count, 0)} <span className="text-[8px]">({((count / totalReadings) * 100).toFixed(1)}%)</span></span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={cn('h-full rounded-full', source === 'SIMULATED' ? 'bg-violet-400' : source === 'MANUAL' ? 'bg-cyan-400' : 'bg-orange-400')}
                        style={{ width: `${(count / totalReadings) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
                <p className="pt-1 text-[9px] text-slate-500">Latest reading: {stats?.latest_reading_at ? new Date(stats.latest_reading_at).toLocaleString('en-IN') : '—'}</p>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <Panel
        title="Unified provider and sensor health"
        subtitle="Last known adapter outcome and stored-telemetry freshness — no hidden network probing"
        action={
          <Badge tone={providerHealth?.overall === 'OK' ? 'ACTIVE' : 'MAINTENANCE'}>
            {providerHealth?.overall ?? 'UNKNOWN'}
          </Badge>
        }
        noPadding
      >
        {!providerHealth ? (
          <LoadingPanel label="Loading provider health" className="min-h-24" />
        ) : (
          <>
            <div className="grid gap-px bg-white/[0.05] sm:grid-cols-2 xl:grid-cols-4">
              {providerHealth.items.map((item: DataSourceHealthItem) => (
                <div key={item.id} className="bg-navy-850/80 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-semibold text-white">{item.name}</p>
                    <Badge tone={item.health_status === 'SUCCESS' || item.health_status === 'LIVE CAPABLE' ? 'ACTIVE' : item.health_status === 'FAILED' || item.health_status === 'DISABLED' ? 'CRITICAL' : 'MAINTENANCE'}>
                      {item.health_status}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[8px] uppercase tracking-wider text-slate-500">{item.mode} · {item.provenance}</p>
                  <div className="mt-2 space-y-0.5 text-[9px] text-slate-400">
                    <p>Last run: {item.last_run_at ? new Date(item.last_run_at).toLocaleString('en-IN') : 'Never in this session'}</p>
                    <p>Latency: {item.last_latency_ms !== null ? `${item.last_latency_ms} ms` : '—'} · Imported: {item.last_records_created ?? '—'}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5">
              <span className="text-[9px] text-slate-500">
                Sensor freshness: <span className="font-mono text-slate-300">{providerHealth.sensor_freshness.status}</span>
                {providerHealth.sensor_freshness.age_hours !== null ? ` · newest reading ${providerHealth.sensor_freshness.age_hours} h old` : ''}
              </span>
              <span className="text-[9px] text-slate-500">Dataset provenance: {stats?.provenance_note ? 'labelled per row' : 'unavailable'}</span>
            </div>
            <p className="border-t border-white/[0.06] px-4 py-2.5 text-[9px] leading-relaxed text-slate-500">
              {providerHealth.sensor_freshness.note}
            </p>
          </>
        )}
      </Panel>

      <Panel title="Authenticated IoT ingestion" subtitle="Idempotent write path for gateway and device readings" noPadding>
        <div className="grid gap-px bg-white/[0.05] sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Shared key', value: ingest?.api_key_configured ? 'Configured' : 'Not configured', detail: 'X-Ingest-Key when set' },
            { label: 'Bearer fallback', value: 'ADMIN / RESPONDER', detail: 'Used when no shared key is set' },
            { label: 'Idempotency', value: 'SHA-256 receipt', detail: 'Station + time + external id' },
            { label: 'Batch limits', value: `${ingest?.max_batch_size ?? 500} readings`, detail: `Max age ${ingest?.max_age_days ?? 90} days` },
          ].map((item) => (
            <div key={item.label} className="bg-navy-850/80 px-3 py-3">
              <p className="text-[8px] uppercase tracking-wider text-slate-500">{item.label}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-200">{item.value}</p>
              <p className="text-[9px] text-slate-500">{item.detail}</p>
            </div>
          ))}
        </div>
        <div className="flex items-start gap-2 px-4 py-3">
          <Radio size={12} className="mt-0.5 shrink-0 text-cyan-400" />
          <p className="text-[9px] leading-relaxed text-slate-500">
            {ingest?.note ?? 'POST /api/ingest/readings accepts batches and records an audit receipt for every item.'} Accepted rows are labelled IMPORTED;
            duplicates are reported rather than overwritten.
          </p>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Geospatial storage" subtitle="Honest PostGIS status">
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
              <span className={cn('rounded-lg p-2', health?.postgis ? 'bg-green-500/10 text-green-400' : 'bg-orange-500/10 text-orange-400')}>
                <HardDrive size={16} />
              </span>
              <div>
                <p className="text-[11px] font-semibold text-slate-200">
                  {health?.postgis ? 'PostGIS extension detected' : 'GeoJSON-in-JSON fallback active'}
                </p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-slate-400">
                  {health?.postgis
                    ? 'Spatial columns are available and the optional PostGIS migration can be used for spatial indexing.'
                    : 'Zone polygons and route lines are stored as GeoJSON documents in PostgreSQL JSON columns. Geography operations are handled in Python; spatial SQL indexing requires PostGIS.'}
                </p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { label: 'Database backend', value: health?.database_backend?.toUpperCase() ?? '—' },
                { label: 'Connection', value: health?.database ?? '—' },
                { label: 'Zones stored', value: formatNumber(stats?.flood_zones ?? null, 0) },
                { label: 'PostGIS extension', value: health?.postgis ? 'Installed' : 'Not installed' },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                  <p className="text-[8px] uppercase tracking-wider text-slate-500">{item.label}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-200">{item.value}</p>
                </div>
              ))}
            </div>
            <p className="rounded-md border border-cyan-500/15 bg-cyan-500/[0.04] px-2.5 py-2 text-[9px] leading-relaxed text-cyan-200/75">
              The additive Alembic migration <code className="font-mono">0005_postgis_spatial_layer</code> provisions geometry columns and GiST
              indexes only when PostGIS is genuinely available. It never fabricates PostGIS support on a PostgreSQL installation that lacks the
              extension, and the fallback is disclosed in the API response.
            </p>
          </div>
        </Panel>

        <Panel title="Database inventory" subtitle="Current row counts from PostgreSQL">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              { label: 'Stations', value: stats?.stations },
              { label: 'Readings', value: stats?.sensor_readings },
              { label: 'Rainfall', value: stats?.rainfall_records },
              { label: 'Flood zones', value: stats?.flood_zones },
              { label: 'Predictions', value: stats?.predictions },
              { label: 'Simulations', value: stats?.simulations },
              { label: 'Citizen reports', value: stats?.citizen_reports },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2.5">
                <p className="text-[8px] uppercase tracking-wider text-slate-500">{item.label}</p>
                <p className="mt-1 font-mono text-lg font-semibold text-white">{formatNumber(item.value ?? null, 0)}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-orange-500/20 bg-orange-500/[0.04] px-3 py-2">
            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-orange-400" />
            <p className="text-[9px] leading-relaxed text-orange-200/80">
              Counts reflect the local demonstration database. They are not operational statistics and should be reset before a fresh demo.
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
