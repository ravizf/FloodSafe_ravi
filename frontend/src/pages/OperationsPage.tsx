import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Home,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  Siren,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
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
  Modal,
  PageHeader,
  Panel,
  RiskBadge,
  Select,
  StatCard,
  Tabs,
  Textarea,
} from '@/components/ui';
import { formatDate, formatNumber, severityColor, statusStyle } from '@/utils/format';
import { cn } from '@/utils/cn';
import { OperationsV2Panel } from '@/components/OperationsV2Panel';
import type {
  EvacuationRoute,
  FloodZone,
  Incident,
  Page,
  ResponseUnit,
  Shelter,
  Severity,
} from '@/types';

type TabId = 'incidents' | 'shelters' | 'units' | 'routes';
type CreateKind = 'incident' | 'shelter' | 'unit' | 'route';

const DEMO_LAT = '21.1458';
const DEMO_LON = '79.0882';

const tabs: { id: TabId; label: string }[] = [
  { id: 'incidents', label: 'Incidents' },
  { id: 'shelters', label: 'Shelters' },
  { id: 'units', label: 'Response units' },
  { id: 'routes', label: 'Evacuation routes' },
];

const severities: Severity[] = ['MINOR', 'MODERATE', 'SEVERE', 'EXTREME'];

export function OperationsPage() {
  const { user, openLogin } = useAuth();
  const [tab, setTab] = useState<TabId>('incidents');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [createKind, setCreateKind] = useState<CreateKind | null>(null);

  const { data: incidents, loading: incidentsLoading, error: incidentsError, reload: reloadIncidents } =
    useApi<Page<Incident>>('/incidents');
  const { data: shelters, loading: sheltersLoading, error: sheltersError, reload: reloadShelters } =
    useApi<Page<Shelter>>('/shelters');
  const { data: units, loading: unitsLoading, error: unitsError, reload: reloadUnits } =
    useApi<Page<ResponseUnit>>('/response-units');
  const { data: routes, loading: routesLoading, error: routesError, reload: reloadRoutes } =
    useApi<Page<EvacuationRoute>>('/evacuation-routes');
  const { data: zones } = useApi<Page<FloodZone>>('/flood-zones');

  const [incidentForm, setIncidentForm] = useState({
    title: '',
    incident_type: 'URBAN_FLOOD',
    zone_id: '',
    severity: 'MODERATE' as Severity,
    description: '',
  });
  const [shelterForm, setShelterForm] = useState({
    name: '',
    address: '',
    latitude: DEMO_LAT,
    longitude: DEMO_LON,
    capacity: '500',
    occupied: '0',
    has_medical: false,
    has_generator: false,
    is_accessible: true,
    status: 'OPEN' as Shelter['status'],
    notes: '',
  });
  const [unitForm, setUnitForm] = useState({
    unit_code: '',
    unit_type: 'Rescue',
    status: 'AVAILABLE' as ResponseUnit['status'],
    assigned_zone_id: '',
    latitude: DEMO_LAT,
    longitude: DEMO_LON,
    personnel_count: '4',
    contact_channel: 'DEMO radio net',
  });
  const [routeForm, setRouteForm] = useState({
    route_name: '',
    start_point: '',
    end_point: '',
    start_lat: DEMO_LAT,
    start_lon: DEMO_LON,
    end_lat: '21.1558',
    end_lon: '79.0982',
    distance_km: '3.5',
    status: 'OPEN' as EvacuationRoute['status'],
    risk_level: 'MODERATE' as EvacuationRoute['risk_level'],
    notes: '',
  });

  const canWrite = user?.appRole === 'ADMINISTRATOR' || user?.appRole === 'EMERGENCY_AUTHORITY';
  const canDelete = user?.appRole === 'ADMINISTRATOR';

  const openIncidentCount = incidents?.items.filter((item) => item.status !== 'RESOLVED').length ?? 0;
  const availableUnits = units?.items.filter((unit) => unit.status === 'AVAILABLE').length ?? 0;
  const blockedRoutes = routes?.items.filter((route) => route.status === 'BLOCKED').length ?? 0;
  const availableCapacity = shelters?.items.reduce((sum, shelter) => sum + shelter.available_capacity, 0) ?? 0;
  const occupied = shelters?.items.reduce((sum, shelter) => sum + shelter.occupied, 0) ?? 0;

  const runAction = async (key: string, action: () => Promise<unknown>, reload: () => Promise<void>) => {
    setBusy(key);
    setNotice(null);
    try {
      await action();
      await reload();
      setNotice({ tone: 'success', text: 'Operation recorded in the demonstration database.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Operation failed' });
    } finally {
      setBusy(null);
    }
  };

  const requireWriter = (): boolean => {
    if (canWrite) return true;
    if (!user) openLogin();
    else setNotice({ tone: 'error', text: user.appRole === 'FIELD_RESPONDER' ? 'This legacy operations panel is read-only for field responders. Use the Express incident actions above.' : 'This legacy operations panel requires an administrator or emergency authority.' });
    return false;
  };

  const toggleChecklist = (incident: Incident, key: string) => {
    if (!requireWriter()) return;
    const checklist = incident.checklist.map((item) => (item.key === key ? { ...item, done: !item.done } : item));
    void runAction(`check-${incident.id}-${key}`, () => api.put(`/incidents/${incident.id}`, { checklist }), reloadIncidents);
  };

  const updateIncidentStatus = (incident: Incident, status: string) => {
    if (!requireWriter()) return;
    void runAction(`incident-${incident.id}`, () => api.put(`/incidents/${incident.id}`, { status }), reloadIncidents);
  };

  const updateShelterOccupancy = (shelter: Shelter, delta: number) => {
    if (!requireWriter()) return;
    const next = Math.max(0, Math.min(shelter.capacity, shelter.occupied + delta));
    void runAction(`shelter-${shelter.id}`, () => api.put(`/shelters/${shelter.id}`, { occupied: next }), reloadShelters);
  };

  const updateUnitStatus = (unit: ResponseUnit, status: string) => {
    if (!requireWriter()) return;
    void runAction(`unit-${unit.id}`, () => api.put(`/response-units/${unit.id}`, { status }), reloadUnits);
  };

  const updateRouteStatus = (route: EvacuationRoute, status: string) => {
    if (!requireWriter()) return;
    void runAction(`route-${route.id}`, () => api.put(`/evacuation-routes/${route.id}`, { status }), reloadRoutes);
  };

  const submitIncident = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireWriter()) return;
    setBusy('create-incident');
    setNotice(null);
    try {
      await api.post<Incident>('/incidents', {
        ...incidentForm,
        zone_id: incidentForm.zone_id ? Number(incidentForm.zone_id) : null,
        assigned_to: user?.full_name ?? null,
      });
      setCreateKind(null);
      setIncidentForm({ title: '', incident_type: 'URBAN_FLOOD', zone_id: '', severity: 'MODERATE', description: '' });
      await reloadIncidents();
      setNotice({ tone: 'success', text: 'Incident opened with the default response checklist.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not create incident' });
    } finally {
      setBusy(null);
    }
  };

  const submitShelter = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireWriter()) return;
    if (Number(shelterForm.occupied) > Number(shelterForm.capacity)) {
      setNotice({ tone: 'error', text: 'Occupancy cannot exceed shelter capacity.' });
      return;
    }
    setBusy('create-shelter');
    setNotice(null);
    try {
      await api.post<Shelter>('/shelters', {
        ...shelterForm,
        latitude: Number(shelterForm.latitude),
        longitude: Number(shelterForm.longitude),
        capacity: Number(shelterForm.capacity),
        occupied: Number(shelterForm.occupied),
        notes: shelterForm.notes || null,
      });
      setCreateKind(null);
      setShelterForm({ ...shelterForm, name: '', address: '', notes: '', occupied: '0' });
      await reloadShelters();
      setNotice({ tone: 'success', text: 'Demonstration shelter created.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not create shelter' });
    } finally {
      setBusy(null);
    }
  };

  const submitUnit = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireWriter()) return;
    setBusy('create-unit');
    setNotice(null);
    try {
      await api.post<ResponseUnit>('/response-units', {
        ...unitForm,
        assigned_zone_id: unitForm.assigned_zone_id ? Number(unitForm.assigned_zone_id) : null,
        latitude: Number(unitForm.latitude),
        longitude: Number(unitForm.longitude),
        personnel_count: Number(unitForm.personnel_count),
      });
      setCreateKind(null);
      setUnitForm({ ...unitForm, unit_code: '', personnel_count: '4' });
      await reloadUnits();
      setNotice({ tone: 'success', text: 'Demonstration response unit created.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not create response unit' });
    } finally {
      setBusy(null);
    }
  };

  const submitRoute = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireWriter()) return;
    setBusy('create-route');
    setNotice(null);
    try {
      await api.post<EvacuationRoute>('/evacuation-routes', {
        ...routeForm,
        start_lat: Number(routeForm.start_lat),
        start_lon: Number(routeForm.start_lon),
        end_lat: Number(routeForm.end_lat),
        end_lon: Number(routeForm.end_lon),
        distance_km: Number(routeForm.distance_km),
        notes: routeForm.notes || null,
      });
      setCreateKind(null);
      setRouteForm({ ...routeForm, route_name: '', start_point: '', end_point: '', notes: '' });
      await reloadRoutes();
      setNotice({ tone: 'success', text: 'Demonstration evacuation route created.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not create evacuation route' });
    } finally {
      setBusy(null);
    }
  };

  const deleteRecord = (kind: 'incident' | 'shelter' | 'unit' | 'route', id: number, label: string, reload: () => Promise<void>) => {
    if (!canDelete) return;
    if (!window.confirm(`Delete ${label}? This removes the demonstration record from the database.`)) return;
    const paths = {
      incident: '/incidents',
      shelter: '/shelters',
      unit: '/response-units',
      route: '/evacuation-routes',
    } as const;
    void runAction(`delete-${kind}-${id}`, () => api.delete(`${paths[kind]}/${id}`), reload);
  };

  const closeCreate = () => {
    if (busy) return;
    setCreateKind(null);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Response coordination / demonstration operations"
        title="Emergency operations"
        description="Coordinate incidents, shelters, response units and evacuation routes in one command view. All records are demonstration data and checklist actions are stored in PostgreSQL."
        actions={
          <>
            <Badge tone="SIMULATED" dot>Demonstration operations</Badge>
            <Button
              size="sm"
              variant="outline"
              icon={RefreshCw}
              onClick={() => {
                void Promise.all([reloadIncidents(), reloadShelters(), reloadUnits(), reloadRoutes()]);
              }}
            >
              Refresh
            </Button>
          </>
        }
      />

      <OperationsV2Panel />

      {!user && (
        <Alert tone="info">
          You are viewing operations as a public observer. <button type="button" onClick={openLogin} className="font-semibold underline">Sign in</button> as an
          administrator or emergency authority to update these legacy PostgreSQL demonstration records.
        </Alert>
      )}
      {user && !canWrite && (
        <Alert tone="warning">Your role has read-only access to these legacy PostgreSQL records. Use the Express 2.0 panel above for your permitted actions.</Alert>
      )}
      {notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Open incidents" value={openIncidentCount} icon={Siren} tone="red" detail={`${incidents?.total ?? 0} total in register`} />
        <StatCard label="Available units" value={availableUnits} icon={Truck} tone="green" detail={`${units?.total ?? 0} units tracked`} />
        <StatCard label="Available shelter capacity" value={formatNumber(availableCapacity, 0)} icon={Home} tone="cyan" detail={`${formatNumber(occupied, 0)} occupants placed`} />
        <StatCard label="Blocked routes" value={blockedRoutes} icon={RouteIcon} tone="orange" detail={`${routes?.total ?? 0} routes assessed`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={tabs} value={tab} onChange={setTab} />
        {(!user || canWrite) && (
          <Button
            size="sm"
            icon={Plus}
            onClick={() => {
              if (!requireWriter()) return;
              setCreateKind(tab === 'incidents' ? 'incident' : tab === 'shelters' ? 'shelter' : tab === 'units' ? 'unit' : 'route');
            }}
          >
            {tab === 'incidents' ? 'New incident' : tab === 'shelters' ? 'New shelter' : tab === 'units' ? 'New unit' : 'New route'}
          </Button>
        )}
        {user && !canWrite && (
          <span className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Read-only role
          </span>
        )}
      </div>

      {tab === 'incidents' && (
        <Panel title="Incident register" subtitle="Checklist toggles and status changes are persisted" noPadding>
          {incidentsLoading ? (
            <LoadingPanel label="Loading incidents" />
          ) : incidentsError ? (
            <EmptyState title="Incident data unavailable" detail={incidentsError} icon={AlertTriangle} />
          ) : !incidents || incidents.items.length === 0 ? (
            <EmptyState title="No incidents recorded" detail="Open an incident to start a response checklist." icon={ClipboardCheck} />
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {incidents.items.map((incident) => {
                const done = incident.checklist.filter((item) => item.done).length;
                const pct = incident.checklist.length ? (done / incident.checklist.length) * 100 : 0;
                return (
                  <div key={incident.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-500">INC-{String(incident.id).padStart(3, '0')}</span>
                          <Badge className={severityColor[incident.severity]}>{incident.severity}</Badge>
                          <Badge tone={incident.status}>{incident.status.replace('_', ' ')}</Badge>
                          {incident.zone_name && <span className="text-[10px] text-slate-500">{incident.zone_name}</span>}
                        </div>
                        <h3 className="mt-1.5 text-sm font-semibold text-white">{incident.title}</h3>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {incident.incident_type.replace(/_/g, ' ')} · assigned {incident.assigned_to ?? 'unassigned'} · opened{' '}
                          {formatDate(incident.created_at)}
                        </p>
                        {incident.description && <p className="mt-1.5 max-w-3xl text-[11px] leading-relaxed text-slate-400">{incident.description}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Select
                          aria-label={`Status for ${incident.title}`}
                          value={incident.status}
                          onChange={(event) => updateIncidentStatus(incident, event.target.value)}
                          className="h-8 w-36 py-1 text-[10px]"
                          disabled={!canWrite}
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="IN_PROGRESS">IN PROGRESS</option>
                          <option value="RESOLVED">RESOLVED</option>
                        </Select>
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete incident ${incident.title}`}
                            title="Delete incident"
                            loading={busy === `delete-incident-${incident.id}`}
                            onClick={() => deleteRecord('incident', incident.id, `incident “${incident.title}”`, reloadIncidents)}
                          >
                            <Trash2 size={13} className="text-red-400" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 grid gap-3 lg:grid-cols-[1.2fr_1fr]">
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {incident.checklist.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() => toggleChecklist(incident, item.key)}
                            disabled={!canWrite || busy === `check-${incident.id}-${item.key}`}
                            className={cn(
                              'flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[10px] transition',
                              item.done
                                ? 'border-green-500/20 bg-green-500/[0.06] text-green-300'
                                : 'border-white/[0.06] bg-white/[0.015] text-slate-400 hover:border-cyan-500/20',
                            )}
                          >
                            <span
                              className={cn(
                                'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border',
                                item.done ? 'border-green-400/50 bg-green-500/20' : 'border-slate-600',
                              )}
                            >
                              {item.done && <ClipboardCheck size={9} />}
                            </span>
                            <span className={cn(item.done && 'line-through opacity-70')}>{item.label}</span>
                          </button>
                        ))}
                      </div>
                      <div>
                        <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-slate-500">
                          <span>Checklist completion</span>
                          <span className="font-mono text-cyan-400">{done}/{incident.checklist.length}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                          <div className="h-full rounded-full bg-cyan-400 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                        <p className="mt-1.5 text-[9px] text-slate-500">Last updated {formatDate(incident.updated_at)}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {tab === 'shelters' && (
        <Panel title="Emergency shelters" subtitle="Occupancy can be adjusted by responders for this demonstration" noPadding>
          {sheltersLoading ? (
            <LoadingPanel label="Loading shelters" />
          ) : sheltersError ? (
            <EmptyState title="Shelter data unavailable" detail={sheltersError} icon={AlertTriangle} />
          ) : !shelters || shelters.items.length === 0 ? (
            <EmptyState title="No shelters configured" icon={Home} />
          ) : (
            <div className="grid gap-px bg-white/[0.05] sm:grid-cols-2 xl:grid-cols-3">
              {shelters.items.map((shelter) => {
                const pct = shelter.capacity ? (shelter.occupied / shelter.capacity) * 100 : 0;
                return (
                  <div key={shelter.id} className="bg-navy-850/80 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">{shelter.name}</h3>
                        <p className="mt-0.5 text-[10px] text-slate-500">{shelter.address}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Badge tone={shelter.status}>{shelter.status}</Badge>
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete shelter ${shelter.name}`}
                            title="Delete shelter"
                            loading={busy === `delete-shelter-${shelter.id}`}
                            onClick={() => deleteRecord('shelter', shelter.id, `shelter “${shelter.name}”`, reloadShelters)}
                          >
                            <Trash2 size={12} className="text-red-400" />
                          </Button>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex items-end justify-between gap-2">
                      <span className="font-mono text-xl font-semibold text-white">{formatNumber(shelter.occupied, 0)}</span>
                      <span className="mb-0.5 text-[10px] text-slate-500">of {formatNumber(shelter.capacity, 0)} places</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={cn('h-full rounded-full', pct >= 90 ? 'bg-red-400' : pct >= 70 ? 'bg-orange-400' : 'bg-cyan-400')}
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {shelter.has_medical && <Badge>Medical</Badge>}
                      {shelter.has_generator && <Badge>Generator</Badge>}
                      {shelter.is_accessible && <Badge>Accessible</Badge>}
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                      <span className="text-[9px] uppercase tracking-wider text-slate-500">
                        {formatNumber(shelter.available_capacity, 0)} places free
                      </span>
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="ghost" disabled={!canWrite || busy === `shelter-${shelter.id}`} onClick={() => updateShelterOccupancy(shelter, -5)}>
                          −5
                        </Button>
                        <Button size="sm" variant="ghost" disabled={!canWrite || busy === `shelter-${shelter.id}`} onClick={() => updateShelterOccupancy(shelter, 5)}>
                          +5
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {tab === 'units' && (
        <Panel title="Response units" subtitle="Deployment status of field teams" noPadding>
          {unitsLoading ? (
            <LoadingPanel label="Loading response units" />
          ) : unitsError ? (
            <EmptyState title="Unit data unavailable" detail={unitsError} icon={AlertTriangle} />
          ) : !units || units.items.length === 0 ? (
            <EmptyState title="No response units" icon={Truck} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table min-w-[760px]">
                <thead>
                  <tr><th>Unit</th><th>Type</th><th>Assigned zone</th><th>Personnel</th><th>Contact</th><th>Status</th><th>Updated</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {units.items.map((unit) => (
                    <tr key={unit.id}>
                      <td className="font-mono text-xs text-cyan-300">{unit.unit_code}</td>
                      <td className="text-slate-300">{unit.unit_type}</td>
                      <td className="text-slate-400">{unit.assigned_zone_name ?? 'Unassigned'}</td>
                      <td className="font-mono">{unit.personnel_count}</td>
                      <td className="text-[10px] text-slate-500">{unit.contact_channel}</td>
                      <td>
                        <Select
                          aria-label={`Status for ${unit.unit_code}`}
                          value={unit.status}
                          onChange={(event) => updateUnitStatus(unit, event.target.value)}
                          disabled={!canWrite}
                          className={cn('h-7 w-32 py-0.5 text-[10px]', statusStyle[unit.status])}
                        >
                          <option value="AVAILABLE">AVAILABLE</option>
                          <option value="ASSIGNED">ASSIGNED</option>
                          <option value="EN_ROUTE">EN ROUTE</option>
                          <option value="OFFLINE">OFFLINE</option>
                        </Select>
                      </td>
                      <td className="text-[10px] text-slate-500">{formatDate(unit.updated_at)}</td>
                      <td>
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete response unit ${unit.unit_code}`}
                            title="Delete response unit"
                            loading={busy === `delete-unit-${unit.id}`}
                            onClick={() => deleteRecord('unit', unit.id, `response unit “${unit.unit_code}”`, reloadUnits)}
                          >
                            <Trash2 size={12} className="text-red-400" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'routes' && (
        <Panel title="Evacuation routes" subtitle="Route status and risk assessment" noPadding>
          {routesLoading ? (
            <LoadingPanel label="Loading evacuation routes" />
          ) : routesError ? (
            <EmptyState title="Route data unavailable" detail={routesError} icon={AlertTriangle} />
          ) : !routes || routes.items.length === 0 ? (
            <EmptyState title="No evacuation routes" icon={RouteIcon} />
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table min-w-[820px]">
                <thead>
                  <tr><th>Route</th><th>From</th><th>To</th><th>Distance</th><th>Risk</th><th>Status</th><th>Notes</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  {routes.items.map((route) => (
                    <tr key={route.id}>
                      <td className="font-medium text-slate-200">{route.route_name}</td>
                      <td className="text-slate-400">{route.start_point}</td>
                      <td className="text-slate-400">{route.end_point}</td>
                      <td className="font-mono">{formatNumber(route.distance_km, 1)} km</td>
                      <td><RiskBadge level={route.risk_level} /></td>
                      <td>
                        <Select
                          aria-label={`Status for ${route.route_name}`}
                          value={route.status}
                          onChange={(event) => updateRouteStatus(route, event.target.value)}
                          disabled={!canWrite}
                          className={cn('h-7 w-32 py-0.5 text-[10px]', statusStyle[route.status])}
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="RESTRICTED">RESTRICTED</option>
                          <option value="BLOCKED">BLOCKED</option>
                        </Select>
                      </td>
                      <td className="max-w-[220px] text-[10px] text-slate-500">{route.notes ?? '—'}</td>
                      <td>
                        {canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Delete evacuation route ${route.route_name}`}
                            title="Delete evacuation route"
                            loading={busy === `delete-route-${route.id}`}
                            onClick={() => deleteRecord('route', route.id, `evacuation route “${route.route_name}”`, reloadRoutes)}
                          >
                            <Trash2 size={12} className="text-red-400" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      <Panel title="Operational doctrine" subtitle="What this module does and does not do">
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { title: 'Implemented', text: 'Incident register, persisted checklists, shelter occupancy, unit and route status, role-protected writes.', tone: 'text-green-400' },
            { title: 'Simulated', text: 'All incidents, shelter populations, field units, routes and contact channels are seeded demonstration records.', tone: 'text-violet-400' },
            { title: 'Future scope', text: 'Live dispatch integration, GPS tracking, SMS/cell-broadcast alerting and resource optimisation.', tone: 'text-orange-400' },
          ].map((item) => (
            <div key={item.title} className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
              <p className={cn('text-[10px] font-semibold uppercase tracking-wider', item.tone)}>{item.title}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{item.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-orange-500/20 bg-orange-500/[0.04] px-3 py-2">
          <Users size={13} className="mt-0.5 shrink-0 text-orange-400" />
          <p className="text-[10px] leading-relaxed text-orange-200/80">
            Demonstration environment only. Do not use these records, statuses or recommendations to direct real field operations.
          </p>
        </div>
      </Panel>

      <Modal
        open={createKind === 'incident'}
        onClose={closeCreate}
        title="Open incident"
        subtitle="Creates a demonstration incident with the default five-point response checklist."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>Cancel</Button>
            <Button form="incident-form" type="submit" loading={busy === 'create-incident'} icon={Plus}>Create incident</Button>
          </>
        }
      >
        <form id="incident-form" onSubmit={submitIncident} className="space-y-3">
          <Field label="Incident title" required>
            <Input required minLength={3} maxLength={160} value={incidentForm.title} onChange={(event) => setIncidentForm({ ...incidentForm, title: event.target.value })} placeholder="e.g. Waterlogged underpass blocking evacuation" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Type" required>
              <Select value={incidentForm.incident_type} onChange={(event) => setIncidentForm({ ...incidentForm, incident_type: event.target.value })}>
                <option value="URBAN_FLOOD">Urban flood</option>
                <option value="DRAIN_BLOCKAGE">Drain blockage</option>
                <option value="LANDSLIDE">Landslide</option>
                <option value="SHELTER">Shelter issue</option>
                <option value="RESCUE">Rescue request</option>
              </Select>
            </Field>
            <Field label="Severity" required>
              <Select value={incidentForm.severity} onChange={(event) => setIncidentForm({ ...incidentForm, severity: event.target.value as Severity })}>
                {severities.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
              </Select>
            </Field>
            <Field label="Zone">
              <Select value={incidentForm.zone_id} onChange={(event) => setIncidentForm({ ...incidentForm, zone_id: event.target.value })}>
                <option value="">Unassigned</option>
                {zones?.items.map((zone) => <option key={zone.id} value={zone.id}>{zone.code} · {zone.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Description" required hint="Minimum 10 characters. Stored as demonstration operational text.">
            <Textarea required minLength={10} value={incidentForm.description} onChange={(event) => setIncidentForm({ ...incidentForm, description: event.target.value })} placeholder="Describe the situation, location and immediate needs…" />
          </Field>
        </form>
      </Modal>

      <Modal
        open={createKind === 'shelter'}
        onClose={closeCreate}
        title="Add emergency shelter"
        subtitle="Creates a demonstration shelter record. Administrative deletes are restricted to admin accounts."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>Cancel</Button>
            <Button form="shelter-form" type="submit" loading={busy === 'create-shelter'} icon={Plus}>Create shelter</Button>
          </>
        }
      >
        <form id="shelter-form" onSubmit={submitShelter} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Shelter name" required>
              <Input required minLength={2} maxLength={140} value={shelterForm.name} onChange={(event) => setShelterForm({ ...shelterForm, name: event.target.value })} placeholder="e.g. Ward community hall" />
            </Field>
            <Field label="Status" required>
              <Select value={shelterForm.status} onChange={(event) => setShelterForm({ ...shelterForm, status: event.target.value as Shelter['status'] })}>
                <option value="OPEN">OPEN</option>
                <option value="FULL">FULL</option>
                <option value="CLOSED">CLOSED</option>
              </Select>
            </Field>
          </div>
          <Field label="Address" required>
            <Input required minLength={2} maxLength={220} value={shelterForm.address} onChange={(event) => setShelterForm({ ...shelterForm, address: event.target.value })} placeholder="Street, ward and landmark" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Capacity" required>
              <Input required type="number" min={0} max={100000} value={shelterForm.capacity} onChange={(event) => setShelterForm({ ...shelterForm, capacity: event.target.value })} />
            </Field>
            <Field label="Occupied" required hint="Cannot exceed capacity.">
              <Input required type="number" min={0} max={100000} value={shelterForm.occupied} onChange={(event) => setShelterForm({ ...shelterForm, occupied: event.target.value })} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Latitude" required>
              <Input required type="number" step="0.0001" min={-90} max={90} value={shelterForm.latitude} onChange={(event) => setShelterForm({ ...shelterForm, latitude: event.target.value })} />
            </Field>
            <Field label="Longitude" required>
              <Input required type="number" step="0.0001" min={-180} max={180} value={shelterForm.longitude} onChange={(event) => setShelterForm({ ...shelterForm, longitude: event.target.value })} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-4 rounded-lg border border-white/[0.06] bg-white/[0.015] px-3 py-2.5">
            {[
              { key: 'has_medical' as const, label: 'Medical facilities' },
              { key: 'has_generator' as const, label: 'Backup generator' },
              { key: 'is_accessible' as const, label: 'Accessible' },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={shelterForm[item.key]}
                  onChange={(event) => setShelterForm({ ...shelterForm, [item.key]: event.target.checked })}
                  className="h-3.5 w-3.5 accent-cyan-500"
                />
                {item.label}
              </label>
            ))}
          </div>
          <Field label="Notes">
            <Textarea value={shelterForm.notes} onChange={(event) => setShelterForm({ ...shelterForm, notes: event.target.value })} placeholder="Optional demonstration notes" />
          </Field>
        </form>
      </Modal>

      <Modal
        open={createKind === 'unit'}
        onClose={closeCreate}
        title="Add response unit"
        subtitle="Registers a demonstration field team in the operations roster."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>Cancel</Button>
            <Button form="unit-form" type="submit" loading={busy === 'create-unit'} icon={Plus}>Create unit</Button>
          </>
        }
      >
        <form id="unit-form" onSubmit={submitUnit} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Unit code" required hint="Must be unique.">
              <Input required minLength={2} maxLength={30} value={unitForm.unit_code} onChange={(event) => setUnitForm({ ...unitForm, unit_code: event.target.value })} placeholder="e.g. DEMO-RESCUE-09" />
            </Field>
            <Field label="Unit type" required>
              <Input required minLength={2} maxLength={60} value={unitForm.unit_type} onChange={(event) => setUnitForm({ ...unitForm, unit_type: event.target.value })} placeholder="Rescue, medical, pump crew…" />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Status" required>
              <Select value={unitForm.status} onChange={(event) => setUnitForm({ ...unitForm, status: event.target.value as ResponseUnit['status'] })}>
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="ASSIGNED">ASSIGNED</option>
                <option value="EN_ROUTE">EN ROUTE</option>
                <option value="OFFLINE">OFFLINE</option>
              </Select>
            </Field>
            <Field label="Personnel" required>
              <Input required type="number" min={0} max={500} value={unitForm.personnel_count} onChange={(event) => setUnitForm({ ...unitForm, personnel_count: event.target.value })} />
            </Field>
            <Field label="Assigned zone">
              <Select value={unitForm.assigned_zone_id} onChange={(event) => setUnitForm({ ...unitForm, assigned_zone_id: event.target.value })}>
                <option value="">Unassigned</option>
                {zones?.items.map((zone) => <option key={zone.id} value={zone.id}>{zone.code} · {zone.name}</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Latitude" required>
              <Input required type="number" step="0.0001" min={-90} max={90} value={unitForm.latitude} onChange={(event) => setUnitForm({ ...unitForm, latitude: event.target.value })} />
            </Field>
            <Field label="Longitude" required>
              <Input required type="number" step="0.0001" min={-180} max={180} value={unitForm.longitude} onChange={(event) => setUnitForm({ ...unitForm, longitude: event.target.value })} />
            </Field>
            <Field label="Contact channel" required>
              <Input required maxLength={60} value={unitForm.contact_channel} onChange={(event) => setUnitForm({ ...unitForm, contact_channel: event.target.value })} />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={createKind === 'route'}
        onClose={closeCreate}
        title="Add evacuation route"
        subtitle="Creates a straight-line demonstration route between two map points."
        footer={
          <>
            <Button variant="ghost" onClick={closeCreate}>Cancel</Button>
            <Button form="route-form" type="submit" loading={busy === 'create-route'} icon={Plus}>Create route</Button>
          </>
        }
      >
        <form id="route-form" onSubmit={submitRoute} className="space-y-3">
          <Field label="Route name" required>
            <Input required minLength={2} maxLength={140} value={routeForm.route_name} onChange={(event) => setRouteForm({ ...routeForm, route_name: event.target.value })} placeholder="e.g. Sitabuldi to stadium shelter" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Start point" required>
              <Input required minLength={2} maxLength={160} value={routeForm.start_point} onChange={(event) => setRouteForm({ ...routeForm, start_point: event.target.value })} />
            </Field>
            <Field label="End point" required>
              <Input required minLength={2} maxLength={160} value={routeForm.end_point} onChange={(event) => setRouteForm({ ...routeForm, end_point: event.target.value })} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Distance (km)" required>
              <Input required type="number" step="0.1" min={0.1} max={1000} value={routeForm.distance_km} onChange={(event) => setRouteForm({ ...routeForm, distance_km: event.target.value })} />
            </Field>
            <Field label="Risk level" required>
              <Select value={routeForm.risk_level} onChange={(event) => setRouteForm({ ...routeForm, risk_level: event.target.value as EvacuationRoute['risk_level'] })}>
                {['LOW', 'MODERATE', 'HIGH', 'CRITICAL'].map((level) => <option key={level} value={level}>{level}</option>)}
              </Select>
            </Field>
            <Field label="Status" required>
              <Select value={routeForm.status} onChange={(event) => setRouteForm({ ...routeForm, status: event.target.value as EvacuationRoute['status'] })}>
                <option value="OPEN">OPEN</option>
                <option value="RESTRICTED">RESTRICTED</option>
                <option value="BLOCKED">BLOCKED</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Start latitude" required>
              <Input required type="number" step="0.0001" min={-90} max={90} value={routeForm.start_lat} onChange={(event) => setRouteForm({ ...routeForm, start_lat: event.target.value })} />
            </Field>
            <Field label="Start longitude" required>
              <Input required type="number" step="0.0001" min={-180} max={180} value={routeForm.start_lon} onChange={(event) => setRouteForm({ ...routeForm, start_lon: event.target.value })} />
            </Field>
            <Field label="End latitude" required>
              <Input required type="number" step="0.0001" min={-90} max={90} value={routeForm.end_lat} onChange={(event) => setRouteForm({ ...routeForm, end_lat: event.target.value })} />
            </Field>
            <Field label="End longitude" required>
              <Input required type="number" step="0.0001" min={-180} max={180} value={routeForm.end_lon} onChange={(event) => setRouteForm({ ...routeForm, end_lon: event.target.value })} />
            </Field>
          </div>
          <Field label="Notes">
            <Textarea value={routeForm.notes} onChange={(event) => setRouteForm({ ...routeForm, notes: event.target.value })} placeholder="Optional access or hazard notes" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
