import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/hooks/useAuth';
import { CommunityPage } from '@/pages/CommunityPage';
import type { FloodZone } from '@/types';

const { getMock, postMock } = vi.hoisted(() => ({ getMock: vi.fn(), postMock: vi.fn() }));

vi.mock('@/services/api', () => ({
  api: {
    get: getMock,
    post: postMock,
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

const zone: FloodZone = {
  id: 1,
  code: 'Z-01',
  name: 'Sitabuldi',
  description: 'Low-lying commercial ward',
  risk_level: 'HIGH',
  risk_score: 72,
  population: 42000,
  area_km2: 4.2,
  centroid_lat: 21.1458,
  centroid_lon: 79.0882,
  geometry_geojson: { type: 'Polygon', coordinates: [[[79.08, 21.14], [79.09, 21.14], [79.09, 21.15], [79.08, 21.14]]] },
  elevation_m: 310,
  drainage_capacity_index: 45,
  land_use: 'Commercial',
  data_source: 'SIMULATED',
  updated_at: '2026-11-06T05:00:00Z',
};

describe('CommunityPage report form', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    getMock.mockImplementation((path: string) => {
      if (path === '/flood-zones') return Promise.resolve({ items: [zone], total: 1 });
      return Promise.resolve({ items: [], total: 0 });
    });
  });

  it('submits a public waterlogging report and shows confirmation', async () => {
    const user = userEvent.setup();
    postMock.mockResolvedValue({
      id: 11,
      reporter_alias: 'Anonymous citizen',
      location_text: 'Sitabuldi underpass',
      latitude: 21.1458,
      longitude: 79.0882,
      water_depth_cm: 40,
      description: 'Water is knee deep across the main road.',
      zone_id: 1,
      zone_name: 'Sitabuldi',
      status: 'UNVERIFIED',
      reviewed_by: null,
      review_note: null,
      created_at: '2026-11-06T06:00:00Z',
      reviewed_at: null,
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CommunityPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Community report queue');

    await user.selectOptions(screen.getAllByRole('combobox')[0], '1');
    await user.clear(screen.getByPlaceholderText('e.g. Near Sitabuldi main market underpass'));
    await user.type(screen.getByPlaceholderText('e.g. Near Sitabuldi main market underpass'), 'Sitabuldi underpass');
    await user.clear(screen.getByPlaceholderText('Water is…'));
    await user.type(screen.getByPlaceholderText('Water is…'), 'Water is knee deep across the main road.');

    const depth = screen.getByDisplayValue('25');
    await user.clear(depth);
    await user.type(depth, '40');

    await user.click(screen.getByRole('button', { name: /submit report/i }));

    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith(
        '/citizen-reports',
        expect.objectContaining({
          location_text: 'Sitabuldi underpass',
          water_depth_cm: 40,
          zone_id: 1,
          latitude: 21.1458,
          longitude: 79.0882,
        }),
      ),
    );
    expect(await screen.findByText(/Report submitted as UNVERIFIED/i)).toBeInTheDocument();
  });
});
