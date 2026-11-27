import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip as LeafletTooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  Crosshair,
  Eye,
  EyeOff,
  Home,
  Layers,
  MapPin,
  Radio,
  RefreshCw,
  Route,
  Shield,
  Siren,
  SlidersHorizontal,
  Truck,
  Waves,
  X,
} from 'lucide-react';
import { useApi } from '@/hooks/useApi';
import { Badge, ErrorState, LoadingPanel, PageHeader, Panel, RiskBadge } from '@/components/ui';
import { formatNumber, riskColor, timeAgo } from '@/utils/format';
import { cn } from '@/utils/cn';
import type { GeoFeature, GeoCollection, RiskLevel, Severity } from '@/types';

const RISKS: RiskLevel[] = ['LOW', 'MODERATE', 'HIGH', 'CRITICAL'];

type LayerKey = 'zones' | 'stations' | 'shelters' | 'units' | 'routes' | 'reports' | 'incidents';

const layerLabels: Record<LayerKey, string> = {
  zones: 'Flood-risk zones',
  stations: 'Monitoring stations',
  shelters: 'Emergency shelters',
  units: 'Rescue units',
  routes: 'Evacuation corridors',
  reports: 'Verified citizen reports',
  incidents: 'Active incidents',
};

const layerShort: Record<LayerKey, string> = {
  zones: 'Zones',
  stations: 'Stations',
  shelters: 'Shelters',
  units: 'Units',
  routes: 'Routes',
  reports: 'Reports',
  incidents: 'Incidents',
};

const layerFeatureType: Record<LayerKey, string> = {
  zones: 'flood_zone',
  stations: 'monitoring_station',
  shelters: 'shelter',
  units: 'response_unit',
  routes: 'evacuation_route',
  reports: 'verified_citizen_report',
  incidents: 'incident',
};

const stageColor: Record<string, string> = {
  NORMAL: '#22d3ee',
  ALERT: '#eab308',
  FLOOD: '#f97316',
  MAJOR_FLOOD: '#ef4444',
};

const SEVERITIES: Severity[] = ['MINOR', 'MODERATE', 'SEVERE', 'EXTREME'];

type ShelterFilter = 'ALL' | 'OPEN' | 'AVAILABLE' | 'FULL' | 'CLOSED';
type SensorFilter = 'ALL' | 'ACTIVE' | 'MAINTENANCE' | 'OFFLINE';

function featureCoordinates(feature: GeoFeature): { lat: number; lng: number } | null {
  const geometry = feature.geometry;
  if (!geometry) return null;
  if (geometry.type === 'Point') return { lat: geometry.coordinates[1], lng: geometry.coordinates[0] };
  if (geometry.type === 'LineString') {
    const first = geometry.coordinates[0];
    return first ? { lat: first[1], lng: first[0] } : null;
  }
  if (geometry.type === 'Polygon') {
    const first = geometry.coordinates[0]?.[0];
    return first ? { lat: first[1], lng: first[0] } : null;
  }
  if (geometry.type === 'MultiPolygon') {
    const first = geometry.coordinates[0]?.[0]?.[0];
    return first ? { lat: first[1], lng: first[0] } : null;
  }
  return null;
}

function formatCoordinate(value: number, axis: 'lat' | 'lng'): string {
  const hemisphere = axis === 'lat' ? (value >= 0 ? 'N' : 'S') : value >= 0 ? 'E' : 'W';
  return `${Math.abs(value).toFixed(4)}° ${hemisphere}`;
}

function FitBounds({ features }: { features: GeoFeature[] }) {
  const map = useMap();
  useEffect(() => {
    const points: [number, number][] = [];
    features.forEach((feature) => {
      const geometry = feature.geometry;
      if (!geometry) return;
      if (geometry.type === 'Point') {
        points.push([geometry.coordinates[1], geometry.coordinates[0]]);
      } else if (geometry.type === 'Polygon') {
        geometry.coordinates[0]?.forEach(([lng, lat]) => points.push([lat, lng]));
      } else if (geometry.type === 'MultiPolygon') {
        geometry.coordinates.forEach((polygon) => polygon[0]?.forEach(([lng, lat]) => points.push([lat, lng])));
      } else if (geometry.type === 'LineString') {
        geometry.coordinates.forEach(([lng, lat]) => points.push([lat, lng]));
      }
    });
    if (points.length > 1) {
      map.fitBounds(L.latLngBounds(points).pad(0.12), { animate: false });
    }
  }, [features, map]);
  return null;
}

function zonePositions(feature: GeoFeature): [number, number][][] {
  const geometry = feature.geometry;
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number]));
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.flatMap((polygon) =>
      polygon.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number])),
    );
  }
  return [];
}

function stationIcon(color: string, selected: boolean): L.DivIcon {
  return L.divIcon({
    className: 'map-station-marker',
    html: `<div class="station-pin ${selected ? 'is-selected' : ''}" style="background:${color};color:${color}"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

function shelterIcon(): L.DivIcon {
  return L.divIcon({
    className: 'map-shelter-marker',
    html: '<div class="shelter-pin">H</div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function unitIcon(): L.DivIcon {
  return L.divIcon({
    className: 'map-shelter-marker',
    html: '<div class="unit-pin"><span>U</span></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-white/[0.05] py-2 text-[11px] last:border-0">
      <span className="shrink-0 text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-200">{value}</span>
    </div>
  );
}

function FeatureDetail({ feature, onClose }: { feature: GeoFeature; onClose: () => void }) {
  const p = feature.properties;
  const isZone = p.feature_type === 'flood_zone';
  const isStation = p.feature_type === 'monitoring_station';
  const isShelter = p.feature_type === 'shelter';
  const isRoute = p.feature_type === 'evacuation_route';
  const isUnit = p.feature_type === 'response_unit';
  const coordinates = featureCoordinates(feature);

  return (
    <div className="absolute bottom-3 right-3 top-3 z-[500] flex w-[310px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-white/10 bg-navy-900/95 shadow-2xl backdrop-blur-xl">
      <div className="flex items-start justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-cyan-500">
            {p.feature_type.replaceAll('_', ' ')}
          </p>
          <h3 className="mt-0.5 text-sm font-semibold leading-tight text-white">{p.name ?? p.route_name ?? p.unit_code ?? p.location_text}</h3>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-white" aria-label="Close feature details">
          <X size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-2">
        {isZone && (
          <>
            <div className="mb-2 flex items-center justify-between">
              <RiskBadge level={p.risk_level ?? 'LOW'} />
              <span className="font-mono text-lg font-semibold text-white">{formatNumber(p.risk_score)}<span className="text-[10px] text-slate-500">/100</span></span>
            </div>
            <p className="mb-2 rounded-md border border-white/[0.06] bg-white/[0.02] px-2 py-1.5 text-[9px] leading-relaxed text-slate-500">
              Stored weighted-index band. Thresholds: LOW &lt;30, MODERATE 30&ndash;54.99, HIGH 55&ndash;74.99, CRITICAL 75+.
              Deterministic scenario data, not a live forecast.
            </p>
            <DetailRow label="Zone code" value={p.code} />
            {coordinates && (
              <DetailRow
                label="Centroid (demo)"
                value={<span className="font-mono text-[10px]">{formatCoordinate(coordinates.lat, 'lat')}, {formatCoordinate(coordinates.lng, 'lng')}</span>}
              />
            )}
            <DetailRow label="Population" value={p.population?.toLocaleString('en-IN')} />
            <DetailRow label="Area" value={`${formatNumber(p.area_km2, 2)} km²`} />
            <DetailRow label="Elevation" value={`${formatNumber(p.elevation_m, 0)} m`} />
            <DetailRow label="Drainage index" value={formatNumber(p.drainage_capacity_index, 0)} />
            <DetailRow label="Land use" value={p.land_use} />
            <DetailRow label="Provenance" value={<Badge tone="SIMULATED">{p.data_source}</Badge>} />
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">{p.description}</p>
            <Link to="/prediction" className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/10 py-2 text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15">
              <Crosshair size={12} /> Run risk prediction
            </Link>
          </>
        )}
        {isStation && (
          <>
            <div className="mb-2 flex items-center justify-between">
              <Badge tone={p.stage_status === 'MAJOR_FLOOD' || p.stage_status === 'FLOOD' ? 'CRITICAL' : p.stage_status === 'ALERT' ? 'MAINTENANCE' : 'ACTIVE'}>
                {p.stage_status?.replaceAll('_', ' ')}
              </Badge>
              <span className="text-[9px] text-slate-500">{timeAgo(p.last_updated)}</span>
            </div>
            <DetailRow label="Station code" value={<span className="font-mono">{p.code}</span>} />
            <DetailRow label="Sensor status" value={<Badge tone={p.status ?? 'ACTIVE'}>{p.status}</Badge>} />
            <DetailRow label="Water level" value={`${formatNumber(p.water_level_m, 2)} m`} />
            <DetailRow label="Rainfall" value={`${formatNumber(p.rainfall_mm, 1)} mm`} />
            <DetailRow label="Rate of rise" value={`${formatNumber(p.rate_of_rise_m_hr, 2)} m/hr`} />
            <DetailRow label="Alert stage" value={`${formatNumber(p.alert_stage_m, 2)} m`} />
            <DetailRow label="Flood stage" value={`${formatNumber(p.flood_stage_m, 2)} m`} />
            <DetailRow label="Major flood" value={`${formatNumber(p.major_flood_stage_m, 2)} m`} />
            <DetailRow label="River" value={p.river_name} />
            <DetailRow label="District" value={p.district} />
            <Link to="/telemetry" className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/10 py-2 text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15">
              <Radio size={12} /> Open hydrograph
            </Link>
          </>
        )}
        {isShelter && (
          <>
            <div className="mb-2 flex items-center justify-between">
              <Badge tone={p.status}>{p.status}</Badge>
              {p.safe_zone && <Badge tone="OPERATIONAL">Safe zone</Badge>}
            </div>
            <DetailRow label="Address" value={p.address} />
            <DetailRow label="Capacity" value={p.capacity} />
            <DetailRow label="Occupied" value={p.occupied} />
            <DetailRow label="Available" value={p.available_capacity} />
            <DetailRow label="Medical" value={p.has_medical ? 'Yes' : 'No'} />
            <DetailRow label="Generator" value={p.has_generator ? 'Yes' : 'No'} />
            <DetailRow label="Accessible" value={p.is_accessible ? 'Yes' : 'No'} />
            <Link to="/operations" className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/10 py-2 text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15">
              <Home size={12} /> Manage shelter
            </Link>
          </>
        )}
        {isRoute && (
          <>
            <div className="mb-2 flex items-center justify-between">
              <Badge tone={p.status}>{p.status}</Badge>
              <RiskBadge level={p.risk_level ?? 'LOW'} />
            </div>
            <DetailRow label="From" value={p.start_point} />
            <DetailRow label="To" value={p.end_point} />
            <DetailRow label="Distance" value={`${formatNumber(p.distance_km, 1)} km`} />
            {p.blocked_road && (
              <p className="mt-2 rounded-md border border-red-500/20 bg-red-500/[0.06] px-2 py-1.5 text-[10px] text-red-300">
                Blocked road — corridor unavailable for evacuation in this scenario.
              </p>
            )}
          </>
        )}
        {isUnit && (
          <>
            <div className="mb-2">
              <Badge tone={p.status}>{p.status?.replaceAll('_', ' ')}</Badge>
            </div>
            <DetailRow label="Unit code" value={p.unit_code} />
            <DetailRow label="Unit type" value={p.unit_type} />
            <DetailRow label="Assigned zone" value={p.assigned_zone ?? 'Unassigned'} />
            <DetailRow label="Personnel" value={p.personnel_count} />
          </>
        )}
        {p.feature_type === 'verified_citizen_report' && (
          <>
            <DetailRow label="Status" value={<Badge tone="VERIFIED">Verified</Badge>} />
            <DetailRow label="Location" value={p.location_text} />
            <DetailRow label="Water depth" value={`${formatNumber(p.water_depth_cm, 0)} cm`} />
            <p className="mt-2 text-[10px] leading-relaxed text-slate-400">{p.description}</p>
          </>
        )}
        {p.feature_type === 'incident' && (
          <>
            <DetailRow label="Severity" value={<Badge tone={p.severity}>{p.severity}</Badge>} />
            <DetailRow label="Status" value={<Badge tone={p.status}>{p.status?.replaceAll('_', ' ')}</Badge>} />
            <DetailRow label="Title" value={p.title} />
          </>
        )}
      </div>
      <div className="border-t border-white/10 px-4 py-2 text-[8px] uppercase tracking-[0.16em] text-slate-600">
        {coordinates
          ? <>Demo coordinate · {formatCoordinate(coordinates.lat, 'lat')}, {formatCoordinate(coordinates.lng, 'lng')} · EPSG:4326</>
          : <>GeoJSON · EPSG:4326 · demo coordinates</>}
      </div>
    </div>
  );
}

export function GisMapPage() {
  const { data, loading, error, reload } = useApi<GeoCollection>('/map/geojson');
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    zones: true,
    stations: true,
    shelters: true,
    units: true,
    routes: true,
    reports: true,
    incidents: true,
  });
  const [riskFilter, setRiskFilter] = useState<Record<RiskLevel, boolean>>({
    LOW: true,
    MODERATE: true,
    HIGH: true,
    CRITICAL: true,
  });
  const [shelterFilter, setShelterFilter] = useState<ShelterFilter>('ALL');
  const [sensorFilter, setSensorFilter] = useState<SensorFilter>('ALL');
  const [severityFilter, setSeverityFilter] = useState<Severity | 'ALL'>('ALL');
  const [panelOpen, setPanelOpen] = useState(true);
  const [selected, setSelected] = useState<GeoFeature | null>(null);

  const features = data?.features ?? [];
  const visibleFeatures = useMemo(
    () =>
      features.filter((feature) => {
        const p = feature.properties;
        const type = p.feature_type;
        if (type === 'flood_zone') return layers.zones && riskFilter[p.risk_level ?? 'LOW'];
        if (type === 'monitoring_station') {
          return layers.stations && (sensorFilter === 'ALL' || p.status === sensorFilter);
        }
        if (type === 'shelter') {
          if (!layers.shelters) return false;
          if (shelterFilter === 'ALL') return true;
          if (shelterFilter === 'AVAILABLE') return p.status === 'OPEN' && (p.available_capacity ?? 0) > 0;
          return p.status === shelterFilter;
        }
        if (type === 'incident') {
          return layers.incidents && (severityFilter === 'ALL' || p.severity === severityFilter);
        }
        if (type === 'response_unit') return layers.units;
        if (type === 'evacuation_route') return layers.routes;
        if (type === 'verified_citizen_report') return layers.reports;
        return false;
      }),
    [features, layers, riskFilter, sensorFilter, shelterFilter, severityFilter],
  );

  const filtersActive =
    sensorFilter !== 'ALL' ||
    shelterFilter !== 'ALL' ||
    severityFilter !== 'ALL' ||
    RISKS.some((risk) => !riskFilter[risk]) ||
    Object.values(layers).some((visible) => !visible);

  const resetFilters = () => {
    setLayers({ zones: true, stations: true, shelters: true, units: true, routes: true, reports: true, incidents: true });
    setRiskFilter({ LOW: true, MODERATE: true, HIGH: true, CRITICAL: true });
    setShelterFilter('ALL');
    setSensorFilter('ALL');
    setSeverityFilter('ALL');
  };

  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    features.forEach((feature) => {
      const type = feature.properties.feature_type;
      result[type] = (result[type] ?? 0) + 1;
    });
    return result;
  }, [features]);

  if (loading && !data) {
    return (
      <div>
        <PageHeader eyebrow="Geospatial intelligence" title="Tactical GIS map" description="Loading layers from /api/map/geojson." />
        <LoadingPanel label="Projecting tactical layers" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader eyebrow="Geospatial intelligence" title="Tactical GIS map" description="Interactive flood-risk common operating picture." />
        <ErrorState message={error ?? 'GIS data unavailable'} onRetry={reload} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Geospatial intelligence / EPSG:4326"
        title="Tactical GIS map"
        description="Simulated flood zones, telemetry stations, shelters, rescue units and evacuation corridors overlaid on a demonstration basin. Drag to pan, scroll to zoom, select any feature."
        actions={
          <>
            {loading && (
              <span className="flex items-center gap-1.5 text-[9px] uppercase tracking-wider text-cyan-300">
                <RefreshCw size={11} className="animate-spin" /> Refreshing
              </span>
            )}
            <Badge tone={data.metadata.postgis ? 'ACTIVE' : 'MAINTENANCE'}>
              {data.metadata.postgis ? 'PostGIS active' : 'GeoJSON fallback'}
            </Badge>
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="rounded-lg border border-white/10 bg-navy-850/70 p-2 text-slate-400 transition hover:border-cyan-500/30 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
              aria-label="Refresh map layers"
            >
              <RefreshCw size={15} className={cn(loading && 'animate-spin')} />
            </button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {[
          { label: 'Flood zones', value: counts.flood_zone ?? 0, icon: Layers, tone: 'text-orange-400' },
          { label: 'Stations', value: counts.monitoring_station ?? 0, icon: Radio, tone: 'text-cyan-400' },
          { label: 'Shelters', value: counts.shelter ?? 0, icon: Home, tone: 'text-green-400' },
          { label: 'Rescue units', value: counts.response_unit ?? 0, icon: Truck, tone: 'text-violet-400' },
          { label: 'Evac routes', value: counts.evacuation_route ?? 0, icon: Route, tone: 'text-blue-400' },
          { label: 'Verified reports', value: counts.verified_citizen_report ?? 0, icon: MapPin, tone: 'text-cyan-300' },
          { label: 'Incidents', value: counts.incident ?? 0, icon: Siren, tone: 'text-red-400' },
        ].map((item) => (
          <div key={item.label} className="flex items-center gap-2.5 rounded-lg border border-white/[0.06] bg-navy-850/70 px-3 py-2.5">
            <item.icon size={14} className={item.tone} />
            <div>
              <div className="font-mono text-sm font-semibold text-white">{item.value}</div>
              <div className="text-[8px] uppercase tracking-wider text-slate-500">{item.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-navy-900 shadow-panel">
        <div className="h-[72vh] min-h-[420px] w-full lg:h-[calc(100vh-320px)] lg:min-h-[540px]">
          <MapContainer center={[21.15, 79.095]} zoom={13} className="h-full w-full" preferCanvas>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
              subdomains="abcd"
            />
            <FitBounds features={visibleFeatures} />

            {visibleFeatures.map((feature) => {
              const p = feature.properties;
              const key = `${p.feature_type}-${p.id}`;
              const selectedNow = selected?.properties.feature_type === p.feature_type && selected.properties.id === p.id;

              if (p.feature_type === 'flood_zone') {
                const positions = zonePositions(feature);
                const color = riskColor[p.risk_level ?? 'LOW'];
                return (
                  <Polygon
                    key={key}
                    positions={positions}
                    pathOptions={{
                      color,
                      weight: selectedNow ? 2.5 : 1.2,
                      fillColor: color,
                      fillOpacity: selectedNow ? 0.28 : 0.14,
                      dashArray: p.risk_level === 'CRITICAL' ? '5 4' : undefined,
                    }}
                    eventHandlers={{ click: () => setSelected(feature) }}
                  >
                    <LeafletTooltip sticky>
                      <strong>{p.name}</strong>
                      <br />
                      {p.risk_level} · score {formatNumber(p.risk_score)}
                    </LeafletTooltip>
                  </Polygon>
                );
              }

              if (p.feature_type === 'monitoring_station' && feature.geometry?.type === 'Point') {
                const [lng, lat] = feature.geometry.coordinates;
                return (
                  <Marker
                    key={key}
                    position={[lat, lng]}
                    icon={stationIcon(stageColor[p.stage_status ?? 'NORMAL'] ?? '#22d3ee', selectedNow)}
                    eventHandlers={{ click: () => setSelected(feature) }}
                  >
                    <LeafletTooltip direction="top" offset={[0, -12]}>
                      <strong>{p.name}</strong>
                      <br />
                      {formatNumber(p.water_level_m, 2)} m · {p.stage_status?.replaceAll('_', ' ')}
                    </LeafletTooltip>
                  </Marker>
                );
              }

              if (p.feature_type === 'shelter' && feature.geometry?.type === 'Point') {
                const [lng, lat] = feature.geometry.coordinates;
                return (
                  <Marker key={key} position={[lat, lng]} icon={shelterIcon()} eventHandlers={{ click: () => setSelected(feature) }}>
                    <LeafletTooltip direction="top" offset={[0, -10]}>
                      <strong>{p.name}</strong>
                      <br />
                      {p.available_capacity} / {p.capacity} available
                    </LeafletTooltip>
                  </Marker>
                );
              }

              if (p.feature_type === 'response_unit' && feature.geometry?.type === 'Point') {
                const [lng, lat] = feature.geometry.coordinates;
                return (
                  <Marker key={key} position={[lat, lng]} icon={unitIcon()} eventHandlers={{ click: () => setSelected(feature) }}>
                    <LeafletTooltip direction="top" offset={[0, -10]}>
                      <strong>{p.unit_code}</strong>
                      <br />
                      {p.unit_type} · {p.status}
                    </LeafletTooltip>
                  </Marker>
                );
              }

              if (p.feature_type === 'evacuation_route' && feature.geometry?.type === 'LineString') {
                const positions = feature.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]);
                const color = p.status === 'BLOCKED' ? '#ef4444' : p.status === 'RESTRICTED' ? '#f97316' : '#22c55e';
                return (
                  <Polyline
                    key={key}
                    positions={positions}
                    pathOptions={{
                      color,
                      weight: selectedNow ? 5 : 3,
                      opacity: 0.85,
                      dashArray: p.status === 'BLOCKED' ? '8 7' : undefined,
                    }}
                    eventHandlers={{ click: () => setSelected(feature) }}
                  >
                    <LeafletTooltip sticky>
                      <strong>{p.route_name}</strong>
                      <br />
                      {p.status} · {p.start_point} → {p.end_point}
                    </LeafletTooltip>
                  </Polyline>
                );
              }

              if (
                (p.feature_type === 'verified_citizen_report' || p.feature_type === 'incident') &&
                feature.geometry?.type === 'Point'
              ) {
                const [lng, lat] = feature.geometry.coordinates;
                const incident = p.feature_type === 'incident';
                return (
                  <CircleMarker
                    key={key}
                    center={[lat, lng]}
                    radius={incident ? 7 : 5}
                    pathOptions={{
                      color: incident ? '#ef4444' : '#22d3ee',
                      fillColor: incident ? '#ef4444' : '#0891b2',
                      fillOpacity: 0.75,
                      weight: 1.5,
                    }}
                    eventHandlers={{ click: () => setSelected(feature) }}
                  >
                    <LeafletTooltip direction="top">
                      <strong>{incident ? p.title : p.location_text}</strong>
                    </LeafletTooltip>
                  </CircleMarker>
                );
              }
              return null;
            })}
          </MapContainer>
        </div>

        <div
          className={cn(
            'pointer-events-auto absolute left-3 top-3 z-[500] overflow-hidden rounded-xl border border-white/10 bg-navy-900/92 shadow-2xl backdrop-blur-xl',
            panelOpen ? 'w-[calc(100%-24px)] max-w-[252px]' : 'w-auto',
          )}
        >
          <button
            type="button"
            onClick={() => setPanelOpen((open) => !open)}
            aria-expanded={panelOpen}
            className="flex w-full items-center gap-2 px-3 py-2 text-left transition hover:bg-white/[0.03]"
          >
            <Layers size={13} className="text-cyan-400" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-300">Layers &amp; filters</span>
            <span className="ml-auto font-mono text-[9px] text-slate-500">{visibleFeatures.length}/{features.length}</span>
            <SlidersHorizontal size={12} className="text-slate-500" />
          </button>
          {panelOpen && (
            <div className="max-h-[54vh] overflow-y-auto border-t border-white/10">
              <div className="grid grid-cols-2 gap-0.5 p-2">
                {(Object.keys(layerLabels) as LayerKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
                    aria-pressed={layers[key]}
                    title={layerLabels[key]}
                    className={cn(
                      'flex items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-[9px] transition',
                      layers[key] ? 'text-slate-300 hover:bg-white/5' : 'text-slate-600 hover:bg-white/[0.03]',
                    )}
                  >
                    {layers[key] ? <Eye size={11} className="shrink-0 text-cyan-400" /> : <EyeOff size={11} className="shrink-0 text-slate-600" />}
                    <span className="truncate">{layerShort[key]}</span>
                    <span className="ml-auto font-mono text-[8px] text-slate-600">{counts[layerFeatureType[key]] ?? 0}</span>
                  </button>
                ))}
              </div>

              <div className="border-t border-white/10 px-3 py-2">
                <p className="mb-1.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Flood severity</p>
                <div className="grid grid-cols-2 gap-1">
                  {RISKS.map((risk) => (
                    <button
                      key={risk}
                      type="button"
                      onClick={() => setRiskFilter((prev) => ({ ...prev, [risk]: !prev[risk] }))}
                      aria-pressed={riskFilter[risk]}
                      className={cn(
                        'flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[8px] font-semibold uppercase tracking-wider transition',
                        riskFilter[risk] ? 'border-white/10 bg-white/[0.04] text-slate-300' : 'border-transparent text-slate-600',
                      )}
                    >
                      <span className="h-1.5 w-1.5 rounded-sm" style={{ background: riskFilter[risk] ? riskColor[risk] : '#334155' }} />
                      {risk}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-white/10 px-3 py-2">
                <label className="block text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Shelter status
                  <select
                    value={shelterFilter}
                    onChange={(event) => setShelterFilter(event.target.value as ShelterFilter)}
                    className="mt-1 w-full rounded-md border border-white/10 bg-navy-850 px-2 py-1 text-[10px] font-normal normal-case tracking-normal text-slate-300 outline-none focus:border-cyan-500/40"
                  >
                    <option value="ALL">All shelters</option>
                    <option value="OPEN">Open</option>
                    <option value="AVAILABLE">Open with capacity</option>
                    <option value="FULL">Full</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </label>
                <label className="block text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Sensor status
                  <select
                    value={sensorFilter}
                    onChange={(event) => setSensorFilter(event.target.value as SensorFilter)}
                    className="mt-1 w-full rounded-md border border-white/10 bg-navy-850 px-2 py-1 text-[10px] font-normal normal-case tracking-normal text-slate-300 outline-none focus:border-cyan-500/40"
                  >
                    <option value="ALL">All sensor states</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="OFFLINE">OFFLINE</option>
                  </select>
                </label>
                <label className="block text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Incident severity
                  <select
                    value={severityFilter}
                    onChange={(event) => setSeverityFilter(event.target.value as Severity | 'ALL')}
                    className="mt-1 w-full rounded-md border border-white/10 bg-navy-850 px-2 py-1 text-[10px] font-normal normal-case tracking-normal text-slate-300 outline-none focus:border-cyan-500/40"
                  >
                    <option value="ALL">All severities</option>
                    {SEVERITIES.map((severity) => (
                      <option key={severity} value={severity}>{severity}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-2">
                <span className="text-[8px] leading-tight text-slate-600">Demo coordinates, not surveyed</span>
                <button
                  type="button"
                  onClick={resetFilters}
                  disabled={!filtersActive}
                  className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-slate-400 transition hover:border-cyan-500/30 hover:text-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>

        <div
          className={cn(
            'pointer-events-none absolute bottom-3 left-3 z-[500] max-w-[calc(100%-24px)] rounded-lg border border-white/10 bg-navy-900/90 px-3 py-2 backdrop-blur-xl',
            selected && 'hidden sm:block',
          )}
        >
          <p className="mb-1.5 text-[8px] font-semibold uppercase tracking-[0.18em] text-slate-500">Legend · demonstration data</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[8px] text-slate-400 sm:grid-cols-4">
            {RISKS.map((risk) => (
              <span key={risk} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-white/10" style={{ background: `${riskColor[risk]}55` }} />
                {risk} zone
              </span>
            ))}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 border-t border-white/5 pt-1.5 text-[8px] text-slate-400">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: stageColor.NORMAL }} /> Normal stage</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: stageColor.ALERT }} /> Alert</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: stageColor.FLOOD }} /> Flood</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: stageColor.MAJOR_FLOOD }} /> Major flood</span>
            <span className="flex items-center gap-1"><span className="flex h-3 w-3 items-center justify-center rounded-[3px] bg-green-500/70 text-[6px] font-bold text-navy-950">H</span> Shelter</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rotate-45 bg-violet-500" /> Rescue unit</span>
            <span className="flex items-center gap-1"><span className="h-0.5 w-3.5 bg-green-500" /> Open route</span>
            <span className="flex items-center gap-1"><span className="h-0.5 w-3.5 bg-orange-500" /> Restricted</span>
            <span className="flex items-center gap-1"><span className="h-0.5 w-3.5 border-t border-dashed border-red-500" /> Blocked</span>
            <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-cyan-400" /> Report</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-2 border-red-500" /> Incident</span>
          </div>
        </div>

        {visibleFeatures.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center bg-navy-950/55">
            <div className="pointer-events-auto mx-4 max-w-xs rounded-xl border border-white/10 bg-navy-900/95 px-4 py-3 text-center shadow-2xl">
              <p className="text-xs font-semibold text-slate-200">No features match the current filters</p>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">Re-enable a layer or clear the severity, shelter and sensor filters.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-semibold text-cyan-300 transition hover:bg-cyan-500/15"
              >
                Reset filters
              </button>
            </div>
          </div>
        )}

        {loading && data && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-[460] flex justify-center">
            <div className="mt-2 flex items-center gap-1.5 rounded-full border border-cyan-500/20 bg-navy-900/95 px-2.5 py-1 text-[9px] text-cyan-300 shadow-lg">
              <RefreshCw size={10} className="animate-spin" /> Refreshing layers
            </div>
          </div>
        )}

        <div className="pointer-events-none absolute right-3 top-3 z-[400] flex items-center gap-1.5 rounded-md border border-red-500/20 bg-navy-900/85 px-2 py-1 text-[8px] uppercase tracking-wider text-red-300 backdrop-blur">
          <AlertTriangle size={10} />
          Simulated geospatial data
        </div>

        {selected && <FeatureDetail feature={selected} onClose={() => setSelected(null)} />}
      </div>

      <Panel className="border-cyan-500/10 bg-cyan-500/[0.025]" title="Geospatial storage note" subtitle="Transparent implementation status">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <Shield size={16} className="mt-0.5 text-cyan-400" />
            <p className="max-w-3xl text-[11px] leading-relaxed text-slate-400">
              {data.metadata.geospatial_storage}. Native PostGIS geometry columns and GiST indexes are added by migration
              <span className="font-mono text-cyan-300"> 0005_postgis_spatial_layer</span> only when the extension is available. When PostGIS is
              active the API serves native spatial SQL; otherwise it falls back to the portable GeoJSON representation and says so.
            </p>
          </div>
          <Badge tone={data.metadata.postgis ? 'ACTIVE' : 'MAINTENANCE'} className="w-fit shrink-0">
            <Waves size={10} />
            {data.metadata.postgis ? 'PostGIS connected' : 'PostGIS not installed'}
          </Badge>
        </div>
      </Panel>
    </div>
  );
}
