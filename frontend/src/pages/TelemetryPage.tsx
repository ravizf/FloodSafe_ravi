import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  CloudRain,
  Download,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingUp,
  Waves,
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
import { api, downloadReadingsCsv } from '@/services/api';
import {
  Alert,
  Badge,
  Button,
  ErrorState,
  Field,
  Input,
  LoadingPanel,
  Modal,
  PageHeader,
  Panel,
  Select,
  Tabs,
  Textarea,
} from '@/components/ui';
import { downloadBlob, formatDate, formatNumber, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { Page, Reading, Station } from '@/types';

const tooltipStyle = {
  background: '#0a1628',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  fontSize: 11,
  color: '#e2e8f0',
};

const emptyStationForm = {
  code: '',
  name: '',
  latitude: '21.145',
  longitude: '79.088',
  river_name: '',
  district: 'Demo District',
  catchment_area_km2: '12',
  alert_stage_m: '3.0',
  flood_stage_m: '4.5',
  major_flood_stage_m: '5.5',
  historical_crest_m: '6.2',
  status: 'ACTIVE',
  sensor_type: 'Radar water-level + tipping bucket',
};

const emptyReadingForm = {
  water_level_m: '',
  discharge_m3s: '',
  rate_of_rise_m_hr: '0.10',
  rainfall_mm: '',
  rainfall_intensity_mm_hr: '',
  soil_moisture_pct: '60',
  temperature_c: '28',
  source: 'MANUAL',
  recorded_at: '',
};

export function TelemetryPage() {
  const { user, openLogin, hasRole } = useAuth();
  const { data: stationPage, loading, error, reload } = useApi<Page<Station>>('/stations', { pollMs: 30000 });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hours, setHours] = useState('24');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [stationModal, setStationModal] = useState<{ mode: 'create' | 'edit'; station?: Station } | null>(null);
  const [stationForm, setStationForm] = useState(emptyStationForm);
  const [readingModal, setReadingModal] = useState(false);
  const [readingForm, setReadingForm] = useState(emptyReadingForm);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'warning'; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const stations = stationPage?.items ?? [];
  const selected = stations.find((station) => station.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId && stations.length > 0) setSelectedId(stations[0].id);
  }, [stations, selectedId]);

  const { data: readingPage, reload: reloadReadings, loading: readingsLoading } = useApi<Page<Reading>>(
    selectedId ? `/stations/${selectedId}/readings?hours=${hours}` : null,
    { pollMs: 30000 },
  );

  const readings = useMemo(() => readingPage?.items ?? [], [readingPage]);

  const historyPageSize = 12;
  const [historyPage, setHistoryPage] = useState(0);
  useEffect(() => {
    setHistoryPage(0);
  }, [selectedId, hours]);

  const descendingReadings = useMemo(() => [...readings].reverse(), [readings]);
  const historyPageCount = Math.max(1, Math.ceil(descendingReadings.length / historyPageSize));
  const currentHistoryPage = Math.min(historyPage, historyPageCount - 1);
  const historySlice = descendingReadings.slice(
    currentHistoryPage * historyPageSize,
    currentHistoryPage * historyPageSize + historyPageSize,
  );

  const filteredStations = useMemo(
    () =>
      stations.filter((station) => {
        const matchesSearch = `${station.name} ${station.code} ${station.river_name} ${station.district}`
          .toLowerCase()
          .includes(search.toLowerCase());
        const matchesStatus = statusFilter === 'ALL' || station.status === statusFilter;
        return matchesSearch && matchesStatus;
      }),
    [stations, search, statusFilter],
  );

  const counts = useMemo(
    () => ({
      active: stations.filter((station) => station.status === 'ACTIVE').length,
      maintenance: stations.filter((station) => station.status === 'MAINTENANCE').length,
      offline: stations.filter((station) => station.status === 'OFFLINE').length,
    }),
    [stations],
  );

  const guardWrite = () => {
    if (!user) {
      openLogin();
      return false;
    }
    if (!hasRole('ADMIN', 'RESPONDER')) {
      setNotice({ tone: 'warning', message: 'Your viewer role cannot modify telemetry. Sign in as an administrator or responder.' });
      return false;
    }
    return true;
  };

  const openCreateStation = () => {
    if (!guardWrite()) return;
    setStationForm(emptyStationForm);
    setStationModal({ mode: 'create' });
  };

  const openEditStation = (station: Station) => {
    if (!guardWrite()) return;
    setStationForm({
      code: station.code,
      name: station.name,
      latitude: String(station.latitude),
      longitude: String(station.longitude),
      river_name: station.river_name,
      district: station.district,
      catchment_area_km2: String(station.catchment_area_km2),
      alert_stage_m: String(station.alert_stage_m),
      flood_stage_m: String(station.flood_stage_m),
      major_flood_stage_m: String(station.major_flood_stage_m),
      historical_crest_m: String(station.historical_crest_m),
      status: station.status,
      sensor_type: station.sensor_type,
    });
    setStationModal({ mode: 'edit', station });
  };

  const saveStation = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    const payload = {
      code: stationForm.code.toUpperCase(),
      name: stationForm.name,
      latitude: Number(stationForm.latitude),
      longitude: Number(stationForm.longitude),
      river_name: stationForm.river_name,
      district: stationForm.district,
      catchment_area_km2: Number(stationForm.catchment_area_km2),
      alert_stage_m: Number(stationForm.alert_stage_m),
      flood_stage_m: Number(stationForm.flood_stage_m),
      major_flood_stage_m: Number(stationForm.major_flood_stage_m),
      historical_crest_m: Number(stationForm.historical_crest_m),
      status: stationForm.status,
      sensor_type: stationForm.sensor_type,
    };
    try {
      if (stationModal?.mode === 'create') {
        const created = await api.post<Station>('/stations', payload);
        setSelectedId(created.id);
        setNotice({ tone: 'success', message: `Station ${created.code} created.` });
      } else if (stationModal?.station) {
        await api.put<Station>(`/stations/${stationModal.station.id}`, payload);
        setNotice({ tone: 'success', message: 'Station configuration updated.' });
      }
      setStationModal(null);
      await reload();
    } catch (err) {
      setNotice({ tone: 'error', message: err instanceof Error ? err.message : 'Unable to save station' });
    } finally {
      setSaving(false);
    }
  };

  const deleteStation = async (station: Station) => {
    if (!guardWrite()) return;
    if (!window.confirm(`Delete ${station.code} and all associated readings? This cannot be undone.`)) return;
    try {
      await api.delete(`/stations/${station.id}`);
      setSelectedId(null);
      setNotice({ tone: 'success', message: `Station ${station.code} deleted.` });
      await reload();
    } catch (err) {
      setNotice({ tone: 'error', message: err instanceof Error ? err.message : 'Unable to delete station' });
    }
  };

  const openReading = () => {
    if (!guardWrite() || !selected) return;
    setReadingForm({
      ...emptyReadingForm,
      water_level_m: selected.latest_water_level_m ? String(selected.latest_water_level_m) : '',
      rainfall_mm: selected.latest_rainfall_mm ? String(selected.latest_rainfall_mm) : '',
      rainfall_intensity_mm_hr: selected.latest_rainfall_mm ? String(selected.latest_rainfall_mm * 4) : '',
      soil_moisture_pct: selected.latest_soil_moisture_pct ? String(selected.latest_soil_moisture_pct) : '60',
    });
    setReadingModal(true);
  };

  const saveReading = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setNotice(null);
    try {
      await api.post<Reading>(`/stations/${selected.id}/readings`, {
        water_level_m: Number(readingForm.water_level_m),
        discharge_m3s: Number(readingForm.discharge_m3s || 0),
        rate_of_rise_m_hr: Number(readingForm.rate_of_rise_m_hr || 0),
        rainfall_mm: Number(readingForm.rainfall_mm || 0),
        rainfall_intensity_mm_hr: Number(readingForm.rainfall_intensity_mm_hr || 0),
        soil_moisture_pct: Number(readingForm.soil_moisture_pct),
        temperature_c: readingForm.temperature_c ? Number(readingForm.temperature_c) : null,
        source: readingForm.source,
        source_detail: 'Manual operator entry via FloodSafe console',
        recorded_at: readingForm.recorded_at ? new Date(readingForm.recorded_at).toISOString() : undefined,
      });
      setReadingModal(false);
      setNotice({ tone: 'success', message: 'Manual observation recorded and marked MANUAL.' });
      await Promise.all([reload(), reloadReadings()]);
    } catch (err) {
      setNotice({ tone: 'error', message: err instanceof Error ? err.message : 'Unable to save reading' });
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = async () => {
    try {
      const blob = await downloadReadingsCsv(selected?.id, Number(hours));
      downloadBlob(blob, `floodsafe-readings-${selected?.code ?? 'all'}-${hours}h.csv`);
      setNotice({ tone: 'success', message: 'CSV export generated from backend data.' });
    } catch (err) {
      setNotice({ tone: 'error', message: err instanceof Error ? err.message : 'Export failed' });
    }
  };

  if (loading && !stationPage) {
    return (
      <div>
        <PageHeader eyebrow="Hydrological network" title="Basin telemetry" description="Loading monitoring network." />
        <LoadingPanel label="Polling gauge stations" />
      </div>
    );
  }

  if (error || !stationPage) {
    return (
      <div>
        <PageHeader eyebrow="Hydrological network" title="Basin telemetry" description="Station network and hydrographs." />
        <ErrorState message={error ?? 'Telemetry unavailable'} onRetry={reload} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Hydrological network / telemetry"
        title="Basin telemetry"
        description="Station-level water stage, discharge, rate of rise, rainfall and soil moisture. Every observation records its provenance."
        actions={
          <>
            <Button variant="secondary" size="sm" icon={Download} onClick={exportCsv}>
              Export CSV
            </Button>
            <Button size="sm" icon={Plus} onClick={openCreateStation}>
              Add station
            </Button>
          </>
        }
      />

      {notice && (
        <Alert tone={notice.tone} onClose={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-white/[0.06] bg-navy-850/70 px-4 py-3">
          <p className="text-[9px] uppercase tracking-wider text-slate-500">Network</p>
          <p className="mt-1 font-mono text-xl font-semibold text-white">{stations.length}</p>
          <p className="text-[9px] text-slate-500">registered stations</p>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-navy-850/70 px-4 py-3">
          <p className="text-[9px] uppercase tracking-wider text-slate-500">Reporting</p>
          <p className="mt-1 font-mono text-xl font-semibold text-green-400">{counts.active}</p>
          <p className="text-[9px] text-slate-500">active sensors</p>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-navy-850/70 px-4 py-3">
          <p className="text-[9px] uppercase tracking-wider text-slate-500">Maintenance</p>
          <p className="mt-1 font-mono text-xl font-semibold text-orange-400">{counts.maintenance}</p>
          <p className="text-[9px] text-slate-500">under service</p>
        </div>
        <div className="rounded-lg border border-white/[0.06] bg-navy-850/70 px-4 py-3">
          <p className="text-[9px] uppercase tracking-wider text-slate-500">Offline</p>
          <p className="mt-1 font-mono text-xl font-semibold text-red-400">{counts.offline}</p>
          <p className="text-[9px] text-slate-500">no live reporting</p>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
        <Panel className="h-fit" title="Station index" subtitle={`${filteredStations.length} shown`} noPadding>
          <div className="space-y-2 border-b border-white/[0.06] p-3">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search code, river, district"
                className="h-8 pl-8 text-[11px]"
              />
            </div>
            <div className="flex gap-1.5">
              <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-8 text-[10px]">
                <option value="ALL">All status</option>
                <option value="ACTIVE">Active</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="OFFLINE">Offline</option>
              </Select>
              <button
                type="button"
                onClick={() => void reload()}
                className="rounded-lg border border-white/10 p-2 text-slate-400 hover:text-cyan-300"
                aria-label="Refresh stations"
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>
          <div className="max-h-[640px] space-y-1.5 overflow-y-auto p-2">
            {filteredStations.length === 0 && <p className="py-10 text-center text-xs text-slate-500">No matching stations.</p>}
            {filteredStations.map((station) => {
              const active = station.id === selectedId;
              return (
                <button
                  key={station.id}
                  type="button"
                  onClick={() => setSelectedId(station.id)}
                  className={cn(
                    'w-full rounded-lg border px-3 py-2.5 text-left transition',
                    active
                      ? 'border-cyan-500/30 bg-cyan-500/[0.06]'
                      : 'border-transparent bg-white/[0.015] hover:border-white/10 hover:bg-white/[0.03]',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold text-cyan-400">{station.code}</span>
                    <Badge tone={station.status}>{station.status}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] font-medium leading-tight text-slate-200">{station.name}</p>
                  <p className="mt-0.5 text-[9px] text-slate-500">{station.river_name} · {station.district}</p>
                  <div className="mt-2 grid grid-cols-3 gap-1 text-[9px]">
                    <span className="text-slate-400"><Waves size={10} className="mr-0.5 inline text-cyan-500" />{formatNumber(station.latest_water_level_m, 2)} m</span>
                    <span className="text-slate-400"><CloudRain size={10} className="mr-0.5 inline text-blue-400" />{formatNumber(station.latest_rainfall_mm)} mm</span>
                    <span className="text-slate-400"><TrendingUp size={10} className="mr-0.5 inline text-orange-400" />{formatNumber(station.latest_rate_of_rise_m_hr, 2)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>

        <div className="space-y-4">
          {!selected && <Panel><p className="py-16 text-center text-xs text-slate-500">Select a station to inspect its telemetry.</p></Panel>}
          {selected && (
            <>
              <Panel
                title={selected.name}
                subtitle={`${selected.code} · ${selected.river_name} · ${selected.district}`}
                action={
                  <div className="flex gap-1.5">
                    <Button variant="secondary" size="sm" icon={Pencil} onClick={() => openEditStation(selected)}>
                      Edit
                    </Button>
                    <Button variant="danger" size="sm" icon={Trash2} onClick={() => void deleteStation(selected)}>
                      Delete
                    </Button>
                  </div>
                }
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: 'Alert stage', value: selected.alert_stage_m, color: 'text-yellow-400', icon: AlertTriangle },
                    { label: 'Flood stage', value: selected.flood_stage_m, color: 'text-orange-400', icon: Waves },
                    { label: 'Major flood', value: selected.major_flood_stage_m, color: 'text-red-400', icon: AlertTriangle },
                    { label: 'Historical crest', value: selected.historical_crest_m, color: 'text-violet-400', icon: Activity },
                  ].map((threshold) => (
                    <div key={threshold.label} className="rounded-lg border border-white/[0.05] bg-white/[0.018] p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] uppercase tracking-wider text-slate-500">{threshold.label}</span>
                        <threshold.icon size={12} className={threshold.color} />
                      </div>
                      <p className="mt-1 font-mono text-lg font-semibold text-slate-200">{formatNumber(threshold.value, 2)}<span className="ml-1 text-[9px] text-slate-500">m</span></p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2 text-[10px] text-slate-500">
                  <span>Status <Badge tone={selected.status}>{selected.status}</Badge></span>
                  <span>Sensor <span className="text-slate-300">{selected.sensor_type}</span></span>
                  <span>Catchment <span className="font-mono text-slate-300">{formatNumber(selected.catchment_area_km2)} km²</span></span>
                  <span>Last packet <span className="text-slate-300">{timeAgo(selected.last_updated)}</span></span>
                  <span>Latest soil <span className="font-mono text-slate-300">{formatNumber(selected.latest_soil_moisture_pct, 0)}%</span></span>
                </div>
              </Panel>

              <Panel
                title="Stage hydrograph"
                subtitle="Observed water level with configured thresholds"
                action={
                  <div className="flex items-center gap-2">
                    <Tabs
                      tabs={[
                        { id: '24', label: '24H' },
                        { id: '48', label: '48H' },
                        { id: '168', label: '7D' },
                      ]}
                      value={hours}
                      onChange={setHours}
                    />
                    <Button variant="outline" size="sm" icon={Plus} onClick={openReading}>
                      Add reading
                    </Button>
                  </div>
                }
              >
                {readingsLoading && readings.length === 0 ? (
                  <LoadingPanel label="Loading hydrograph" className="min-h-[300px]" />
                ) : (
                  <div className="h-[320px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={readings} margin={{ top: 12, right: 10, left: -18, bottom: 0 }}>
                        <defs>
                          <linearGradient id="stageFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.25} />
                            <stop offset="100%" stopColor="#60a5fa" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="recorded_at"
                          tickLine={false}
                          axisLine={false}
                          minTickGap={40}
                          tickFormatter={(value: string) =>
                            new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                          }
                        />
                        <YAxis yAxisId="stage" tickLine={false} axisLine={false} width={50} unit=" m" domain={[0, 'auto']} />
                        <YAxis yAxisId="rain" orientation="right" tickLine={false} axisLine={false} width={42} unit=" mm" />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          labelFormatter={(value: string) => formatDate(value)}
                          formatter={(value: number, name: string) => [
                            name === 'water_level_m' ? `${value} m` : name === 'rainfall_mm' ? `${value} mm` : value,
                            name === 'water_level_m' ? 'Stage' : name === 'rainfall_mm' ? 'Rainfall' : name,
                          ]}
                        />
                        <Area yAxisId="rain" type="monotone" dataKey="rainfall_mm" fill="#22d3ee" fillOpacity={0.08} stroke="#0891b2" strokeWidth={1} />
                        <Line yAxisId="stage" type="monotone" dataKey="water_level_m" stroke="#60a5fa" strokeWidth={2.2} dot={false} fill="url(#stageFill)" />
                        <ReferenceLine yAxisId="stage" y={selected.alert_stage_m} stroke="#eab308" strokeDasharray="5 4" label={{ value: 'ALERT', fill: '#eab308', fontSize: 9, position: 'insideTopRight' }} />
                        <ReferenceLine yAxisId="stage" y={selected.flood_stage_m} stroke="#f97316" strokeDasharray="5 4" label={{ value: 'FLOOD', fill: '#f97316', fontSize: 9, position: 'insideTopRight' }} />
                        <ReferenceLine yAxisId="stage" y={selected.major_flood_stage_m} stroke="#ef4444" strokeDasharray="5 4" label={{ value: 'MAJOR', fill: '#ef4444', fontSize: 9, position: 'insideTopRight' }} />
                        <ReferenceLine yAxisId="stage" y={selected.historical_crest_m} stroke="#a78bfa" strokeDasharray="2 5" label={{ value: 'CREST', fill: '#a78bfa', fontSize: 9, position: 'insideBottomRight' }} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[9px] text-slate-500">
                  <span>{readings.length} observations · {readings[0]?.source ?? 'SIMULATED'} provenance</span>
                  <span>Hydrograph thresholds are configuration values, not official warnings.</span>
                </div>
              </Panel>

              <Panel title="Recent observations" subtitle="Newest first · 12 readings per page" noPadding>
                <div className="overflow-x-auto">
                  <table className="data-table min-w-[720px]">
                    <thead>
                      <tr>
                        <th>Recorded</th>
                        <th>Stage</th>
                        <th>Discharge</th>
                        <th>Rise</th>
                        <th>Rainfall</th>
                        <th>Intensity</th>
                        <th>Soil</th>
                        <th>Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {historySlice.map((reading) => (
                        <tr key={reading.id}>
                          <td className="whitespace-nowrap text-[10px] text-slate-500">{formatDate(reading.recorded_at)}</td>
                          <td className="font-mono text-slate-200">{formatNumber(reading.water_level_m, 2)} m</td>
                          <td className="font-mono">{formatNumber(reading.discharge_m3s)} m³/s</td>
                          <td className={reading.rate_of_rise_m_hr > 0.2 ? 'font-mono text-orange-400' : 'font-mono'}>{formatNumber(reading.rate_of_rise_m_hr, 2)}</td>
                          <td className="font-mono">{formatNumber(reading.rainfall_mm)} mm</td>
                          <td className="font-mono">{formatNumber(reading.rainfall_intensity_mm_hr)} mm/hr</td>
                          <td className="font-mono">{formatNumber(reading.soil_moisture_pct, 0)}%</td>
                          <td><Badge tone={reading.source}>{reading.source}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {readings.length === 0 ? (
                  <div className="px-4 py-8 text-center">
                    <p className="text-xs font-medium text-slate-400">No readings in this time window</p>
                    <p className="mt-1 text-[10px] text-slate-600">Widen the window, choose another station, or record a manual observation.</p>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-3 py-2">
                    <span className="text-[9px] text-slate-500">
                      Showing {currentHistoryPage * historyPageSize + 1}&ndash;
                      {Math.min((currentHistoryPage + 1) * historyPageSize, descendingReadings.length)} of {descendingReadings.length} observations
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setHistoryPage((page) => Math.max(0, page - 1))}
                        disabled={currentHistoryPage === 0}
                      >
                        Previous
                      </Button>
                      <span className="font-mono text-[9px] text-slate-500">{currentHistoryPage + 1}/{historyPageCount}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setHistoryPage((page) => Math.min(historyPageCount - 1, page + 1))}
                        disabled={currentHistoryPage >= historyPageCount - 1}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(stationModal)}
        onClose={() => setStationModal(null)}
        title={stationModal?.mode === 'create' ? 'Register monitoring station' : 'Edit monitoring station'}
        subtitle="Station configuration is stored in PostgreSQL. Coordinates are demonstration values."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setStationModal(null)}>Cancel</Button>
            <Button type="submit" form="station-form" loading={saving}>
              {stationModal?.mode === 'create' ? 'Create station' : 'Save changes'}
            </Button>
          </>
        }
      >
        <form id="station-form" onSubmit={saveStation} className="grid gap-3 sm:grid-cols-2">
          <Field label="Station code" required hint="Unique identifier, e.g. FS-NGR">
            <Input required disabled={stationModal?.mode === 'edit'} value={stationForm.code} onChange={(event) => setStationForm({ ...stationForm, code: event.target.value })} placeholder="FS-NEW" />
          </Field>
          <Field label="Station name" required>
            <Input required value={stationForm.name} onChange={(event) => setStationForm({ ...stationForm, name: event.target.value })} placeholder="River gauge name" />
          </Field>
          <Field label="Latitude" required>
            <Input required type="number" step="0.0001" value={stationForm.latitude} onChange={(event) => setStationForm({ ...stationForm, latitude: event.target.value })} />
          </Field>
          <Field label="Longitude" required>
            <Input required type="number" step="0.0001" value={stationForm.longitude} onChange={(event) => setStationForm({ ...stationForm, longitude: event.target.value })} />
          </Field>
          <Field label="River / water body">
            <Input value={stationForm.river_name} onChange={(event) => setStationForm({ ...stationForm, river_name: event.target.value })} />
          </Field>
          <Field label="District">
            <Input value={stationForm.district} onChange={(event) => setStationForm({ ...stationForm, district: event.target.value })} />
          </Field>
          <Field label="Catchment area (km²)">
            <Input type="number" step="0.1" min="0.1" value={stationForm.catchment_area_km2} onChange={(event) => setStationForm({ ...stationForm, catchment_area_km2: event.target.value })} />
          </Field>
          <Field label="Sensor status">
            <Select value={stationForm.status} onChange={(event) => setStationForm({ ...stationForm, status: event.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="MAINTENANCE">Maintenance</option>
              <option value="OFFLINE">Offline</option>
            </Select>
          </Field>
          <Field label="Alert stage (m)"><Input type="number" step="0.01" min="0" value={stationForm.alert_stage_m} onChange={(event) => setStationForm({ ...stationForm, alert_stage_m: event.target.value })} /></Field>
          <Field label="Flood stage (m)"><Input type="number" step="0.01" min="0" value={stationForm.flood_stage_m} onChange={(event) => setStationForm({ ...stationForm, flood_stage_m: event.target.value })} /></Field>
          <Field label="Major flood stage (m)"><Input type="number" step="0.01" min="0" value={stationForm.major_flood_stage_m} onChange={(event) => setStationForm({ ...stationForm, major_flood_stage_m: event.target.value })} /></Field>
          <Field label="Historical crest (m)"><Input type="number" step="0.01" min="0" value={stationForm.historical_crest_m} onChange={(event) => setStationForm({ ...stationForm, historical_crest_m: event.target.value })} /></Field>
          <Field label="Sensor type" className="sm:col-span-2">
            <Textarea rows={2} value={stationForm.sensor_type} onChange={(event) => setStationForm({ ...stationForm, sensor_type: event.target.value })} />
          </Field>
        </form>
      </Modal>

      <Modal
        open={readingModal}
        onClose={() => setReadingModal(false)}
        title={`Add reading — ${selected?.code ?? ''}`}
        subtitle="Manual observations are stored with source=MANUAL. Values are not used as live forecasts."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReadingModal(false)}>Cancel</Button>
            <Button type="submit" form="reading-form" loading={saving}>Record observation</Button>
          </>
        }
      >
        <form id="reading-form" onSubmit={saveReading} className="grid gap-3 sm:grid-cols-2">
          <Field label="Water level (m)" required><Input required type="number" step="0.01" min="0" value={readingForm.water_level_m} onChange={(event) => setReadingForm({ ...readingForm, water_level_m: event.target.value })} /></Field>
          <Field label="Discharge (m³/s)"><Input type="number" step="0.1" min="0" value={readingForm.discharge_m3s} onChange={(event) => setReadingForm({ ...readingForm, discharge_m3s: event.target.value })} /></Field>
          <Field label="Rate of rise (m/hr)"><Input type="number" step="0.01" value={readingForm.rate_of_rise_m_hr} onChange={(event) => setReadingForm({ ...readingForm, rate_of_rise_m_hr: event.target.value })} /></Field>
          <Field label="Rainfall (mm)"><Input type="number" step="0.1" min="0" value={readingForm.rainfall_mm} onChange={(event) => setReadingForm({ ...readingForm, rainfall_mm: event.target.value })} /></Field>
          <Field label="Rainfall intensity (mm/hr)"><Input type="number" step="0.1" min="0" value={readingForm.rainfall_intensity_mm_hr} onChange={(event) => setReadingForm({ ...readingForm, rainfall_intensity_mm_hr: event.target.value })} /></Field>
          <Field label="Soil moisture (%)"><Input required type="number" step="0.1" min="0" max="100" value={readingForm.soil_moisture_pct} onChange={(event) => setReadingForm({ ...readingForm, soil_moisture_pct: event.target.value })} /></Field>
          <Field label="Temperature (°C)"><Input type="number" step="0.1" min="-50" max="60" value={readingForm.temperature_c} onChange={(event) => setReadingForm({ ...readingForm, temperature_c: event.target.value })} /></Field>
          <Field label="Source">
            <Select value={readingForm.source} onChange={(event) => setReadingForm({ ...readingForm, source: event.target.value })}>
              <option value="MANUAL">Manual</option>
              <option value="SIMULATED">Simulated</option>
              <option value="IMPORTED">Imported</option>
            </Select>
          </Field>
          <Field label="Recorded at" hint="Leave blank to use the current server time." className="sm:col-span-2">
            <Input type="datetime-local" value={readingForm.recorded_at} onChange={(event) => setReadingForm({ ...readingForm, recorded_at: event.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
