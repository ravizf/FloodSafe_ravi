import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/hooks/useAuth';
import { AdvisoriesPage } from '@/pages/AdvisoriesPage';
import type { Advisory } from '@/types';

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

function advisory(overrides: Partial<Advisory>): Advisory {
  return {
    id: 1,
    identifier: 'FS-DEMO-20261106-001',
    zone_id: 1,
    zone_name: 'Sitabuldi',
    severity: 'SEVERE',
    headline: 'Flood watch for low-lying wards',
    description: 'Heavy rainfall is expected to continue for six hours.',
    instruction: 'Move to higher ground and avoid underpasses.',
    headline_hi: 'निचले इलाकों के लिए बाढ़ चेतावनी',
    description_hi: 'छह घंटे तक भारी बारिश जारी रहने की संभावना है।',
    instruction_hi: 'ऊंचे स्थान पर जाएं और अंडरपास से बचें।',
    status: 'ACTIVE',
    is_demo: true,
    issued_by: 'Demo Operator',
    issued_at: '2026-11-06T05:00:00Z',
    expires_at: null,
    acknowledged_at: null,
    acknowledged_by: null,
    created_at: '2026-11-06T05:00:00Z',
    ...overrides,
  };
}

describe('AdvisoriesPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    postMock.mockReset();
    getMock.mockImplementation((path: string) => {
      if (path === '/advisories') {
        return Promise.resolve({
          items: [
            advisory({}),
            advisory({ id: 2, identifier: 'FS-DEMO-20261106-002', status: 'ACKNOWLEDGED', headline: 'All-clear for central wards' }),
          ],
          total: 2,
        });
      }
      return Promise.resolve({ items: [], total: 0 });
    });
    postMock.mockResolvedValue(advisory({ status: 'ACKNOWLEDGED' }));
  });

  it('renders bilingual advisories and generates a CAP XML preview', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <AdvisoriesPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Flood watch for low-lying wards')).toBeInTheDocument();
    expect(screen.getByText('All-clear for central wards')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /cap xml/i })[0]);

    await waitFor(() => {
      expect(document.querySelector('pre')?.textContent).toContain('FS-DEMO-20261106-001');
    });
    expect(document.querySelector('pre')?.textContent).toContain('urn:oasis:names:tc:emergency:cap:1.2');
  });

  it('acknowledges an active advisory through the API', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <AuthProvider>
          <AdvisoriesPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    await screen.findByText('Flood watch for low-lying wards');
    await user.click(screen.getByRole('button', { name: /^acknowledge$/i }));

    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/advisories/1/acknowledge', {}));
    expect(await screen.findByText(/acknowledged\./i)).toBeInTheDocument();
  });
});
