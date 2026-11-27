import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/hooks/useAuth';
import { DataManagementPage } from '@/pages/DataManagementPage';
import { PredictionPage } from '@/pages/PredictionPage';
import type { MlStatus, SourceHealth } from '@/types';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('@/services/api', () => ({
  api: {
    get: getMock,
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status = 0;
  },
  setAuthLostHandler: vi.fn(),
  clearSession: vi.fn(),
  getRefreshToken: vi.fn(),
  storeSession: vi.fn(),
}));

const sourceHealth: SourceHealth = {
  generated_at: '2026-11-24T09:00:00Z',
  overall: 'ATTENTION',
  items: [
    {
      id: 'open-meteo',
      name: 'Open-Meteo weather & rainfall',
      category: 'Weather API',
      status: 'AVAILABLE (KEYLESS)',
      description: 'Live current conditions.',
      provenance: 'LIVE FORECAST',
      configured: true,
      enabled: true,
      capabilities: ['current weather'],
      mode: 'LIVE',
      health_status: 'LIVE CAPABLE',
      last_run_at: null,
      last_run_status: null,
      last_latency_ms: null,
      last_records_created: null,
      last_detail: null,
    },
  ],
  live_providers: {},
  sensor_freshness: {
    latest_reading_at: null,
    age_hours: null,
    status: 'NO_DATA',
    fresh_within_hours: 6,
    stale_after_hours: 72,
    note: 'No stored reading falls inside the freshness window.',
  },
  provenance_policy: 'SIMULATED rows are labelled.',
};

const mlStatus: MlStatus = {
  available: true,
  enabled: true,
  artifacts_dir: 'ml/artifacts',
  artifacts: [{ name: 'flood_risk_model.joblib', bytes: 5334 }],
  selected_model: 'logistic_regression',
  trained_at: '2026-11-24T09:00:00Z',
  dataset: {
    name: 'FloodSafe synthetic smoke test',
    source: 'Locally generated',
    license: 'Generated locally',
    provenance: 'SYNTHETIC',
    rows: 2400,
    class_distribution: { LOW: 600, MODERATE: 600, HIGH: 600, CRITICAL: 600 },
  },
  synthetic: true,
  warning: 'SYNTHETIC SMOKE TEST ONLY. Not evidence of real-world flood skill.',
  limitations: ['No temporal split.'],
  selection_rule: 'highest mean cross-validated macro F1',
  models: [
    {
      model_name: 'logistic_regression',
      cv_f1_macro_mean: 0.5834,
      cv_f1_macro_std: 0.01,
      holdout: {
        accuracy: 0.6729,
        balanced_accuracy: 0.6,
        precision_macro: 0.6,
        recall_macro: 0.6,
        f1_macro: 0.5856,
        f1_weighted: 0.65,
      },
    },
  ],
  active_engine: 'ml',
  labels: ['CRITICAL', 'HIGH', 'LOW', 'MODERATE'],
  note: 'Metrics are from an actual training run.',
};

describe('platform panels', () => {
  beforeEach(() => {
    getMock.mockReset();
    localStorage.clear();
    getMock.mockImplementation((path: string) => {
      if (path === '/data-sources') {
        return Promise.resolve({ items: [], note: 'Adapters listed by the API.' });
      }
      if (path === '/data-management/stats') {
        return Promise.resolve({
          stations: 8,
          sensor_readings: 448,
          rainfall_records: 144,
          flood_zones: 8,
          predictions: 6,
          simulations: 3,
          citizen_reports: 4,
          latest_reading_at: null,
          reading_sources: { SIMULATED: 448 },
          postgis: false,
          provenance_note: 'Labelled per row.',
        });
      }
      if (path === '/health') {
        return Promise.resolve({
          status: 'ok',
          app: 'FloodSafe API',
          version: '1.0.0',
          environment: 'test',
          database: 'connected',
          database_backend: 'postgresql',
          postgis: false,
          timestamp: '2026-11-24T09:00:00Z',
        });
      }
      if (path === '/data-sources/health') {
        return Promise.resolve(sourceHealth);
      }
      if (path === '/ingest/status') {
        return Promise.resolve({
          configured: true,
          api_key_configured: false,
          accepted_auth: ['ADMIN/RESPONDER bearer token'],
          max_batch_size: 500,
          max_clock_skew_minutes: 15,
          max_age_days: 90,
          idempotency: 'sha256(station_id, recorded_at, external_id)',
          note: 'Register the station first.',
        });
      }
      if (path === '/ml/status') {
        return Promise.resolve(mlStatus);
      }
      if (path === '/predictions/methodology') {
        return Promise.resolve({
          name: 'FloodSafe explainable weighted-index baseline',
          version: 'explainable-weighted-v1',
          type: 'Deterministic rule-based weighted index (not machine learning)',
          weights: { rainfall_intensity: 0.2, water_level: 0.2 },
          thresholds: {
            LOW: { min: 0, max: 30 },
            MODERATE: { min: 30, max: 55 },
            HIGH: { min: 55, max: 75 },
            CRITICAL: { min: 75, max: 100 },
          },
          normalization: { rainfall_intensity: 'intensity / 80' },
          limitations: ['Not a calibrated forecast.'],
          ml_status: 'Optional classifier available.',
        });
      }
      return Promise.resolve({ items: [], total: 0 });
    });
  });

  it('shows unified source health and ingestion status on data management', async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <DataManagementPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Unified provider and sensor health')).toBeInTheDocument();
    expect(screen.getByText('Open-Meteo weather & rainfall')).toBeInTheDocument();
    expect(screen.getByText('LIVE CAPABLE')).toBeInTheDocument();
    expect(screen.getByText('Authenticated IoT ingestion')).toBeInTheDocument();
    expect(screen.getByText('SHA-256 receipt')).toBeInTheDocument();
  });

  it('surfaces the trained classifier and its synthetic-data warning', async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <PredictionPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Optional classifier status')).toBeInTheDocument();
    expect(screen.getAllByText('logistic_regression').length).toBeGreaterThan(0);
    expect(screen.getByText(/SYNTHETIC SMOKE TEST ONLY/i)).toBeInTheDocument();
    expect(screen.getByText(/trained classifier can be selected/i)).toBeInTheDocument();
  });
});
