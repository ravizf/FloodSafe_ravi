import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationsV2Panel } from '@/components/OperationsV2Panel';

const { getMock, postMock, patchMock, openLoginMock, citizen } = vi.hoisted(() => ({
  getMock: vi.fn(), postMock: vi.fn(), patchMock: vi.fn(), openLoginMock: vi.fn(),
  citizen: { appRole: 'REGISTERED_CITIZEN', role: 'VIEWER', id: 'citizen-1' },
}));

vi.mock('@/services/api', () => ({
  apiV2: { get: getMock, post: postMock, patch: patchMock },
  ApiError: class ApiError extends Error { status = 500; },
}));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: citizen, openLogin: openLoginMock }),
}));

describe('Express operations frontend panel', () => {
  beforeEach(() => {
    getMock.mockReset(); postMock.mockReset(); patchMock.mockReset(); openLoginMock.mockReset();
    getMock.mockImplementation((path: string) => {
      if (path.startsWith('/alerts')) return Promise.resolve({ items: [{ _id: 'alert-1', title: 'River watch', description: 'Rising water', severity: 'HIGH', affectedArea: 'North bank', status: 'ACTIVE' }], total: 1 });
      if (path.startsWith('/teams')) return Promise.resolve({ items: [{ _id: 'team-1', teamId: 'TEAM-1', name: 'Rescue North', assignedRegion: 'North', availability: 'AVAILABLE' }], total: 1 });
      if (path.startsWith('/incidents')) return Promise.resolve({ items: [{ _id: 'incident-1', incidentId: 'INC-1', incidentType: 'FLOODING', location: 'North bank', description: 'Water entered homes', severity: 'MODERATE', status: 'REPORTED' }], total: 1 });
      return Promise.resolve({ items: [], total: 0 });
    });
    postMock.mockResolvedValue({ item: {} });
  });

  it('shows public projections and omits management actions for citizens', async () => {
    render(<OperationsV2Panel />);
    expect(await screen.findByText('River watch')).toBeInTheDocument();
    expect(screen.getByText('Rescue North')).toBeInTheDocument();
    expect(await screen.findByText('INC-1 · North bank')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /assign rescue/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish alert' })).not.toBeInTheDocument();
  });

  it('submits a citizen report without reporter identity or administrative fields', async () => {
    render(<OperationsV2Panel />);
    await screen.findByText('River watch');
    fireEvent.change(screen.getByLabelText('Incident identifier'), { target: { value: 'CIT-2026-01' } });
    fireEvent.change(screen.getByLabelText('Incident type'), { target: { value: 'ROAD_FLOODING' } });
    fireEvent.change(screen.getByLabelText('Location'), { target: { value: 'Bridge road' } });
    fireEvent.change(screen.getByLabelText('Severity'), { target: { value: 'SEVERE' } });
    fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '21.1458' } });
    fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '79.0882' } });
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Flood water blocks the road.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit incident report' }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/incidents', expect.any(Object)));
    const body = postMock.mock.calls[0][1] as Record<string, unknown>;
    expect(body).toEqual({ incidentId: 'CIT-2026-01', incidentType: 'ROAD_FLOODING', location: 'Bridge road', coordinates: { latitude: 21.1458, longitude: 79.0882 }, description: 'Flood water blocks the road.', severity: 'SEVERE' });
    expect(body).not.toHaveProperty('reporterId');
    expect(body).not.toHaveProperty('assignedTeamId');
    expect(body).not.toHaveProperty('status');
  });
});
