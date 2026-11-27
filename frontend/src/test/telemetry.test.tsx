import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/hooks/useAuth';
import { TelemetryPage } from '@/pages/TelemetryPage';
import type { Station } from '@/types';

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
  downloadReadingsCsv: vi.fn(),
  setAuthLostHandler: vi.fn(),
  clearSession: vi.fn(),
  getRefreshToken: vi.fn(),
  storeSession: vi.fn(),
}));

function station(id: number, code: string, name: string, status: Station['status']): Station {
  return {
    id,
    code,
    name,
    latitude: 21.14 + id / 100,
    longitude: 79.08 + id / 100,
    river_name: `${name} river`,
    district: 'Demo District',
    catchment_area_km2: 30 + id,
    alert_stage_m: 3,
    flood_stage_m: 4.5,
    major_flood_stage_m: 5.5,
    historical_crest_m: 6.2,
    status,
    sensor_type: 'Radar water-level',
    last_updated: '2026-11-06T05:45:00Z',
    created_at: '2026-01-01T00:00:00Z',
    latest_water_level_m: 3.2,
    latest_rainfall_mm: 12,
    latest_rate_of_rise_m_hr: 0.12,
    latest_soil_moisture_pct: 68,
    latest_reading_at: '2026-11-06T05:45:00Z',
  };
}

const stations = [
  station(1, 'NGP-01', 'Alpha Gauge', 'ACTIVE'),
  station(2, 'NGP-02', 'Beta Gauge', 'MAINTENANCE'),
];

describe('TelemetryPage filters', () => {
  beforeEach(() => {
    getMock.mockReset();
    getMock.mockImplementation((path: string) => {
      if (path === '/stations') return Promise.resolve({ items: stations, total: stations.length });
      return Promise.resolve({ items: [], total: 0 });
    });
  });

  it('filters the station index by search text and status', async () => {
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <AuthProvider>
          <TelemetryPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('2 shown')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha Gauge').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Beta Gauge').length).toBeGreaterThan(0);

    await user.type(screen.getByPlaceholderText('Search code, river, district'), 'Alpha');

    expect(await screen.findByText('1 shown')).toBeInTheDocument();
    expect(screen.queryByText('Beta Gauge')).not.toBeInTheDocument();

    await user.clear(screen.getByPlaceholderText('Search code, river, district'));
    await user.selectOptions(screen.getByRole('combobox'), 'MAINTENANCE');

    expect(await screen.findByText('1 shown')).toBeInTheDocument();
    expect(screen.getAllByText('Alpha Gauge')).toHaveLength(1);
    expect(screen.getAllByText('Beta Gauge').length).toBeGreaterThan(0);
  });
});
