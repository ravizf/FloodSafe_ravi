import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('@/services/api', () => {
  class ApiError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }
  return { api: { get: getMock }, ApiError };
});

import { ApiError } from '@/services/api';
import { DashboardPage } from '@/pages/DashboardPage';
import type { DashboardSummary } from '@/types';

const summary: DashboardSummary = {
  generated_at: '2026-11-06T06:00:00Z',
  disclaimer: 'Demonstration only.',
  data_provenance: 'SIMULATED',
  kpis: {
    total_stations: 8,
    active_stations: 6,
    critical_zones: 2,
    severe_zones: 1,
    critical_and_high_zones: 3,
    current_rainfall_mm_hr: 24.4,
    current_water_level_m: 3.12,
    soil_moisture_pct: 71,
    overall_risk_score: 64.8,
    overall_risk_category: 'HIGH',
    active_advisories: 2,
    available_shelter_capacity: 620,
    open_shelters: 5,
    shelter_total_capacity: 900,
    shelter_occupied: 280,
    open_incidents: 3,
  },
  risk_distribution: [
    { level: 'LOW', count: 2, color: '#22c55e' },
    { level: 'MODERATE', count: 3, color: '#eab308' },
    { level: 'HIGH', count: 2, color: '#f97316' },
    { level: 'CRITICAL', count: 1, color: '#ef4444' },
  ],
  rainfall_series: [{ time: '2026-11-06T05:00:00Z', label: '05:00', rainfall_mm_hr: 22.5, water_level_m: 3.1 }],
  water_level_series: [{ time: '2026-11-06T05:00:00Z', label: '05:00', rainfall_mm_hr: 22.5, water_level_m: 3.1 }],
  recent_readings: [],
  recent_advisories: [],
  station_status: { ACTIVE: 6, MAINTENANCE: 1, OFFLINE: 1 },
  system_health: [{ name: 'Database', status: 'OPERATIONAL', detail: 'PostgreSQL connected' }],
  quick_stats: { predictions: 4, simulations: 2, citizen_reports: 3, response_units: 8 },
};

describe('DashboardPage', () => {
  beforeEach(() => {
    getMock.mockReset();
  });

  it('renders KPIs, charts and provenance from the dashboard summary', async () => {
    getMock.mockResolvedValueOnce(summary);

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Operational overview')).toBeInTheDocument();
    expect(screen.getByText('Monitoring stations')).toBeInTheDocument();
    expect(screen.getByText('Critical flood zones')).toBeInTheDocument();
    expect(screen.getByText('Shelter capacity available')).toBeInTheDocument();
    expect(screen.getByText('Rainfall intensity — last 24 hours')).toBeInTheDocument();
    expect(screen.getByText('Flood-risk distribution')).toBeInTheDocument();
    expect(screen.getByText('Recent sensor readings')).toBeInTheDocument();
    expect(screen.getByText('Demonstration data')).toBeInTheDocument();
    expect(screen.getByText('SIMULATED')).toBeInTheDocument();
  });

  it('shows a retryable error state when the API fails', async () => {
    getMock.mockRejectedValueOnce(new ApiError(500, 'Database unreachable'));

    render(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Data link unavailable')).toBeInTheDocument();
    expect(screen.getByText('Database unreachable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry connection/i })).toBeInTheDocument();
  });
});
