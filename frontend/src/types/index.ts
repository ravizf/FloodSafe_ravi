export type RiskLevel = 'LOW' | 'MODERATE' | 'HIGH' | 'CRITICAL';
export type Severity = 'MINOR' | 'MODERATE' | 'SEVERE' | 'EXTREME';
export type Role = 'ADMIN' | 'RESPONDER' | 'VIEWER';
export type AppRole = 'ADMINISTRATOR' | 'EMERGENCY_AUTHORITY' | 'FIELD_RESPONDER' | 'REGISTERED_CITIZEN';

export interface User {
  id: number | string;
  username: string;
  email: string;
  full_name: string;
  role: Role;
  appRole?: AppRole;
  is_active: boolean;
  created_at: string;
}

export interface ExpressUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string | null;
  permissions: string[];
}

export interface AuthSessionResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: ExpressUser;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface Station {
  id: number;
  code: string;
  name: string;
  latitude: number;
  longitude: number;
  river_name: string;
  district: string;
  catchment_area_km2: number;
  alert_stage_m: number;
  flood_stage_m: number;
  major_flood_stage_m: number;
  historical_crest_m: number;
  status: 'ACTIVE' | 'MAINTENANCE' | 'OFFLINE';
  sensor_type: string;
  last_updated: string;
  created_at: string;
  latest_water_level_m: number | null;
  latest_rainfall_mm: number | null;
  latest_rate_of_rise_m_hr: number | null;
  latest_soil_moisture_pct: number | null;
  latest_reading_at: string | null;
}

export interface Reading {
  id: number;
  station_id: number;
  station_name: string | null;
  station_code: string | null;
  water_level_m: number;
  discharge_m3s: number;
  rate_of_rise_m_hr: number;
  rainfall_mm: number;
  rainfall_intensity_mm_hr: number;
  soil_moisture_pct: number;
  temperature_c: number | null;
  source: 'SIMULATED' | 'MANUAL' | 'IMPORTED';
  source_detail: string | null;
  recorded_at: string;
  created_at: string;
}

export interface FloodZone {
  id: number;
  code: string;
  name: string;
  description: string | null;
  risk_level: RiskLevel;
  risk_score: number;
  population: number;
  area_km2: number;
  centroid_lat: number;
  centroid_lon: number;
  geometry_geojson: GeoJSONPolygon | GeoJSONMultiPolygon;
  elevation_m: number;
  drainage_capacity_index: number;
  land_use: string;
  data_source: string;
  updated_at: string;
}

export interface GeoJSONPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface GeoJSONMultiPolygon {
  type: 'MultiPolygon';
  coordinates: number[][][][];
}

export interface GeoJSONLineString {
  type: 'LineString';
  coordinates: number[][];
}

export interface GeoFeatureProperties {
  feature_type:
    | 'flood_zone'
    | 'monitoring_station'
    | 'shelter'
    | 'response_unit'
    | 'evacuation_route'
    | 'verified_citizen_report'
    | 'incident';
  id: number;
  name?: string;
  code?: string;
  risk_level?: RiskLevel;
  risk_score?: number;
  population?: number;
  area_km2?: number;
  elevation_m?: number;
  drainage_capacity_index?: number;
  land_use?: string;
  data_source?: string;
  description?: string;
  status?: string;
  river_name?: string;
  district?: string;
  water_level_m?: number | null;
  rainfall_mm?: number | null;
  rate_of_rise_m_hr?: number | null;
  stage_status?: string;
  alert_stage_m?: number;
  flood_stage_m?: number;
  major_flood_stage_m?: number;
  last_updated?: string;
  address?: string;
  capacity?: number;
  occupied?: number;
  available_capacity?: number;
  has_medical?: boolean;
  has_generator?: boolean;
  is_accessible?: boolean;
  safe_zone?: boolean;
  unit_code?: string;
  unit_type?: string;
  assigned_zone?: string | null;
  personnel_count?: number;
  route_name?: string;
  start_point?: string;
  end_point?: string;
  distance_km?: number;
  blocked_road?: boolean;
  location_text?: string;
  water_depth_cm?: number;
  reported_at?: string;
  title?: string;
  severity?: Severity;
}

export interface GeoFeature {
  type: 'Feature';
  geometry:
    | { type: 'Point'; coordinates: number[] }
    | GeoJSONPolygon
    | GeoJSONMultiPolygon
    | GeoJSONLineString
    | null;
  properties: GeoFeatureProperties;
}

export interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
  metadata: {
    coordinate_system: string;
    data_provenance: string;
    postgis: boolean;
    geospatial_storage: string;
    note: string;
  };
}

export interface Shelter {
  id: number;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  capacity: number;
  occupied: number;
  available_capacity: number;
  has_medical: boolean;
  has_generator: boolean;
  is_accessible: boolean;
  status: 'OPEN' | 'FULL' | 'CLOSED';
  notes: string | null;
  updated_at: string;
}

export interface ResponseUnit {
  id: number;
  unit_code: string;
  unit_type: string;
  status: 'AVAILABLE' | 'ASSIGNED' | 'EN_ROUTE' | 'OFFLINE';
  assigned_zone_id: number | null;
  assigned_zone_name: string | null;
  latitude: number;
  longitude: number;
  personnel_count: number;
  contact_channel: string;
  updated_at: string;
}

export interface EvacuationRoute {
  id: number;
  route_name: string;
  start_point: string;
  end_point: string;
  start_lat: number;
  start_lon: number;
  end_lat: number;
  end_lon: number;
  distance_km: number;
  status: 'OPEN' | 'RESTRICTED' | 'BLOCKED';
  risk_level: RiskLevel;
  geometry_geojson: GeoJSONLineString;
  notes: string | null;
  updated_at: string;
}

export interface ChecklistItem {
  key: string;
  label: string;
  done: boolean;
}

export interface Incident {
  id: number;
  title: string;
  incident_type: string;
  zone_id: number | null;
  zone_name: string | null;
  severity: Severity;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  description: string | null;
  checklist: ChecklistItem[];
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
}

export interface Advisory {
  id: number;
  identifier: string;
  zone_id: number | null;
  zone_name: string | null;
  severity: Severity;
  headline: string;
  description: string;
  instruction: string;
  headline_hi: string | null;
  description_hi: string | null;
  instruction_hi: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'ACKNOWLEDGED' | 'EXPIRED';
  is_demo: boolean;
  issued_by: string | null;
  issued_at: string;
  expires_at: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  created_at: string;
}

export interface RiskFactor {
  key: string;
  label: string;
  raw_value: number;
  unit: string;
  normalized: number;
  weight: number;
  contribution: number;
  description: string;
}

export interface AffectedZone {
  id: number;
  code: string;
  name: string;
  risk_level: RiskLevel;
  risk_score: number;
  population: number;
  distance_km: number | null;
}

export interface PredictionResult {
  risk_score: number;
  risk_category: RiskLevel;
  risk_color: string;
  factors: RiskFactor[];
  affected_zones: AffectedZone[];
  actions: string[];
  engine: string;
  data_provenance: string;
  disclaimer: string;
  inputs: Record<string, unknown>;
  model?: (MlPrediction & {
    risk_index?: number;
    risk_index_rule?: string;
    factor_breakdown_source?: string;
  }) | null;
  created_at: string | null;
  prediction_id: number | null;
}

export interface TimelinePoint {
  hour: number;
  water_level_m: number;
  rainfall_mm_hr: number;
  risk_score: number;
  risk_category: RiskLevel;
  phase: string;
}

export interface SimulationResult extends PredictionResult {
  timeline: TimelinePoint[];
  peak_water_level_m: number;
  runoff_volume_m3: number;
  simulation_id: number | null;
  scenario_name: string;
  caution: string;
}

export interface SimulationHistory {
  id: number;
  scenario_name: string;
  inputs: Record<string, unknown>;
  risk_score: number;
  risk_category: RiskLevel;
  factors: RiskFactor[];
  affected_zones: AffectedZone[];
  actions: string[];
  timeline: TimelinePoint[];
  peak_water_level_m: number;
  runoff_volume_m3: number;
  engine: string;
  data_provenance: string;
  created_by: string | null;
  created_at: string;
}

export interface CitizenReport {
  id: number;
  reporter_alias: string;
  location_text: string;
  latitude: number;
  longitude: number;
  water_depth_cm: number;
  description: string;
  zone_id: number | null;
  zone_name: string | null;
  status: 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface DashboardKpis {
  total_stations: number;
  active_stations: number;
  critical_zones: number;
  severe_zones: number;
  critical_and_high_zones: number;
  current_rainfall_mm_hr: number;
  current_water_level_m: number;
  soil_moisture_pct: number;
  overall_risk_score: number;
  overall_risk_category: RiskLevel;
  active_advisories: number;
  available_shelter_capacity: number;
  open_shelters: number;
  shelter_total_capacity: number;
  shelter_occupied: number;
  open_incidents: number;
}

export interface SeriesPoint {
  time: string;
  label: string;
  rainfall_mm_hr: number;
  water_level_m: number;
}

export interface SystemHealth {
  name: string;
  status: string;
  detail: string;
}

export interface DashboardSummary {
  generated_at: string;
  disclaimer: string;
  data_provenance: string;
  kpis: DashboardKpis;
  risk_distribution: { level: RiskLevel; count: number; color: string }[];
  rainfall_series: SeriesPoint[];
  water_level_series: SeriesPoint[];
  recent_readings: Reading[];
  recent_advisories: Pick<Advisory, 'id' | 'identifier' | 'headline' | 'severity' | 'status' | 'is_demo' | 'issued_at' | 'zone_name'>[];
  station_status: Record<string, number>;
  system_health: SystemHealth[];
  quick_stats: {
    predictions: number;
    simulations: number;
    citizen_reports: number;
    response_units: number;
  };
}

export interface DataSource {
  id: string;
  name: string;
  category: string;
  status: string;
  description: string;
  provenance: string;
  configured: boolean;
  capabilities: string[];
  enabled?: boolean;
  mode?: string;
  keyless?: boolean;
}

export interface DataStats {
  stations: number;
  sensor_readings: number;
  rainfall_records: number;
  flood_zones: number;
  predictions: number;
  simulations: number;
  citizen_reports: number;
  latest_reading_at: string | null;
  reading_sources: Record<string, number>;
  postgis: boolean;
  provenance_note: string;
}

export interface Health {
  status: string;
  app: string;
  version: string;
  environment: string;
  database: string;
  database_backend: string;
  postgis: boolean;
  timestamp: string;
}

export interface Methodology {
  name: string;
  version: string;
  type: string;
  weights: Record<string, number>;
  thresholds: Record<string, { min: number; max: number }>;
  normalization: Record<string, string>;
  limitations: string[];
  ml_status: string;
}

export interface DataSourceHealthItem extends DataSource {
  enabled: boolean;
  mode: string;
  keyless?: boolean;
  health_status: string;
  last_run_at: string | null;
  last_run_status: string | null;
  last_latency_ms: number | null;
  last_records_created: number | null;
  last_detail: string | null;
}

export interface SourceHealth {
  generated_at: string;
  overall: 'OK' | 'ATTENTION';
  items: DataSourceHealthItem[];
  live_providers: Record<string, unknown>;
  sensor_freshness: {
    latest_reading_at: string | null;
    age_hours: number | null;
    status: 'FRESH' | 'STALE' | 'HISTORICAL' | 'NO_DATA';
    fresh_within_hours: number;
    stale_after_hours: number;
    note: string;
  };
  provenance_policy: string;
}

export interface MlModelScore {
  model_name: string;
  cv_f1_macro_mean: number | null;
  cv_f1_macro_std: number | null;
  holdout: {
    accuracy: number | null;
    balanced_accuracy: number | null;
    precision_macro: number | null;
    recall_macro: number | null;
    f1_macro: number | null;
    f1_weighted: number | null;
  };
}

export interface MlStatus {
  available: boolean;
  enabled: boolean;
  artifacts_dir: string;
  artifacts: { name: string; bytes: number }[];
  selected_model?: string | null;
  trained_at?: string | null;
  dataset?: {
    name?: string | null;
    source?: string | null;
    license?: string | null;
    provenance?: string | null;
    rows?: number | null;
    class_distribution?: Record<string, number> | null;
  } | null;
  synthetic?: boolean;
  warning?: string | null;
  limitations?: string[];
  selection_rule?: string | null;
  models?: MlModelScore[];
  active_engine: string;
  labels?: string[];
  note?: string;
  reason?: string;
}

export interface MlPrediction {
  available: boolean;
  predicted_risk: RiskLevel;
  confidence: number;
  probabilities: Record<string, number>;
  model: string;
  trained_at: string | null;
  dataset_provenance: string;
  dataset_name: string | null;
  synthetic: boolean;
  warning: string | null;
  class_order: string[];
}

export interface IngestStatus {
  configured: boolean;
  api_key_configured: boolean;
  accepted_auth: string[];
  max_batch_size: number;
  max_clock_skew_minutes: number;
  max_age_days: number;
  idempotency: string;
  note: string;
}

export interface NotificationStatus {
  status_counts: Record<string, number>;
  channel_counts: Record<string, number>;
  total: number;
  max_attempts: number;
  live_send_enabled: boolean;
  policy: string;
  providers: {
    email: {
      configured_provider: string;
      effective_provider: string;
      live_ready: boolean;
      live_send_enabled: boolean;
      smtp_configured: boolean;
      sandbox_outbox: string;
    };
    sms: {
      configured_provider: string;
      effective_provider: string;
      live_ready: boolean;
      live_send_enabled: boolean;
      note: string;
    };
  };
}

export interface PlatformCapability {
  status: string;
  detail?: string | null;
  blocker?: string | null;
}

export interface PlatformStatus {
  generated_at: string;
  environment: string;
  capabilities: Record<string, PlatformCapability & Record<string, unknown>>;
  disclaimer: string;
}
