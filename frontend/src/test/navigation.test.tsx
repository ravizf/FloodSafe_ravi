import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '@/hooks/useAuth';
import { Sidebar } from '@/components/layout/Sidebar';

const expectedLinks: { label: string; href: string }[] = [
  { label: 'Dashboard', href: '/' },
  { label: 'Tactical GIS Map', href: '/map' },
  { label: 'Basin Telemetry', href: '/telemetry' },
  { label: 'Flood Prediction', href: '/prediction' },
  { label: 'Surge Simulator', href: '/simulator' },
  { label: 'Emergency Operations', href: '/operations' },
  { label: 'CAP Advisories', href: '/advisories' },
  { label: 'Community Safety', href: '/community' },
  { label: 'Data Management', href: '/data' },
  { label: 'System Architecture', href: '/architecture' },
];

describe('application navigation', () => {
  it('exposes all ten operational routes with the correct targets', () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <Sidebar open onClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>,
    );

    expectedLinks.forEach(({ label, href }) => {
      const link = screen.getByRole('link', { name: new RegExp(`^${label}$`, 'i') });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute('href', href);
    });
  });

  it('marks the active route and keeps the demonstration notice visible', () => {
    render(
      <MemoryRouter initialEntries={['/operations']}>
        <AuthProvider>
          <Sidebar open onClose={() => {}} />
        </AuthProvider>
      </MemoryRouter>,
    );

    const active = screen.getByRole('link', { name: /^Emergency Operations$/i });
    expect(active.className).toContain('text-cyan-300');
    expect(screen.getByText(/Demonstration environment/i)).toBeInTheDocument();
  });
});
