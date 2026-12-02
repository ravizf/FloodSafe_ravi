import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Menu, RadioTower, ShieldCheck, Signal, UserRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useApi } from '@/hooks/useApi';
import { Badge } from '@/components/ui';
import { cn } from '@/utils/cn';
import type { Advisory, Health, Page } from '@/types';

const pageTitles: Record<string, string> = {
  '/': 'Command Overview',
  '/map': 'Tactical GIS Map',
  '/telemetry': 'Basin Telemetry',
  '/prediction': 'Flood Risk Prediction',
  '/simulator': 'Hydrological Surge Simulator',
  '/operations': 'Emergency Operations',
  '/advisories': 'CAP Advisory Centre',
  '/community': 'Community Safety',
  '/data': 'Data Management',
  '/architecture': 'System Architecture',
};

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, openLogin, logout } = useAuth();
  const [clock, setClock] = useState(new Date());
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { data: health } = useApi<Health>('/health', { pollMs: 30000 });
  const { data: advisories } = useApi<Page<Advisory>>('/advisories?status=ACTIVE', { pollMs: 60000 });

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const online = health?.status === 'ok';
  const title = pageTitles[location.pathname] ?? 'FloodSafe';
  const activeAdvisories = advisories?.total ?? 0;
  const advisoryLabel =
    activeAdvisories === 0 ? 'No active advisories' : `${activeAdvisories} active ${activeAdvisories === 1 ? 'advisory' : 'advisories'}`;
  const roleDescription = user?.appRole === 'ADMINISTRATOR'
    ? 'Administrator access, including user and operational management.'
    : user?.appRole === 'EMERGENCY_AUTHORITY'
      ? 'Emergency authority access for alerts, incidents, teams, and advisories.'
      : user?.appRole === 'FIELD_RESPONDER'
        ? 'Field responder access for incident reporting and permitted response updates.'
        : user?.appRole === 'REGISTERED_CITIZEN'
          ? 'Public data access, citizen incident reports, and safety guidance.'
          : 'Sign in through Express to access protected operations.';

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-white/[0.06] bg-navy-950/85 px-4 backdrop-blur-xl sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onMenu}
          className="rounded-lg border border-white/10 p-2 text-slate-300 transition hover:bg-white/5 lg:hidden"
          aria-label="Open navigation"
        >
          <Menu size={17} />
        </button>
        <div className="hidden sm:block">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-slate-500">
            <RadioTower size={11} className="text-cyan-500" />
            FloodSafe Operations
            <span className="text-slate-700">/</span>
            <span className="text-slate-400">{title}</span>
          </div>
        </div>
        <div className="sm:hidden">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">{title}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <div className="hidden items-center gap-2 rounded-lg border border-white/[0.07] bg-navy-900/60 px-2.5 py-1.5 md:flex">
          <Signal size={12} className={online ? 'text-green-400' : 'text-red-400'} />
          <span className="text-[10px] font-medium text-slate-400">{online ? 'API ONLINE' : 'API LINK DOWN'}</span>
          <span className="h-3 w-px bg-white/10" />
          <span className="font-mono text-[10px] text-slate-500">{health?.database_backend?.toUpperCase() ?? 'DB'}</span>
        </div>

        <div className="hidden rounded-lg border border-white/[0.07] bg-navy-900/60 px-2.5 py-1.5 lg:block">
          <span className="font-mono text-[10px] tracking-wider text-slate-400">
            {clock.toLocaleTimeString('en-GB', { hour12: false })}
          </span>
          <span className="ml-1.5 text-[9px] uppercase tracking-wider text-slate-600">IST</span>
        </div>

        <Badge tone="SIMULATED" dot className="hidden xl:inline-flex">
          Demo data
        </Badge>

        <button
          type="button"
          onClick={() => navigate('/advisories')}
          className="relative rounded-lg border border-white/[0.07] bg-navy-900/60 p-2 text-slate-400 transition hover:border-cyan-500/25 hover:text-cyan-300"
          aria-label={`Notifications: ${advisoryLabel}`}
          title={advisoryLabel}
        >
          <Bell size={15} />
          {activeAdvisories > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-navy-950 bg-orange-500 px-1 font-mono text-[8px] font-bold text-navy-950">
              {activeAdvisories > 9 ? '9+' : activeAdvisories}
            </span>
          )}
        </button>

        {user ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className={cn(
                'flex items-center gap-2 rounded-lg border border-white/[0.07] bg-navy-900/60 py-1 pl-1 pr-2.5 text-left transition hover:border-cyan-500/25',
                menuOpen && 'border-cyan-500/30',
              )}
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-cyan-500/10 font-mono text-[9px] font-bold text-cyan-300">
                {user.full_name
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)}
              </div>
              <div className="hidden sm:block">
                <p className="text-[10px] font-semibold leading-tight text-slate-200">{user.username}</p>
                <p className="text-[8px] uppercase leading-tight tracking-wider text-cyan-500">{user.appRole ?? user.role}</p>
              </div>
              <ChevronDown
                size={12}
                className={cn('hidden text-slate-500 transition sm:block', menuOpen && 'rotate-180 text-cyan-400')}
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Account menu"
                className="absolute right-0 top-[calc(100%+8px)] w-60 overflow-hidden rounded-xl border border-white/10 bg-navy-900/97 shadow-2xl backdrop-blur-xl"
              >
                <div className="border-b border-white/[0.07] px-3 py-2.5">
                  <p className="truncate text-[11px] font-semibold text-slate-200">{user.full_name}</p>
                  <p className="truncate text-[9px] text-slate-500">{user.email}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Badge tone={user.appRole === 'ADMINISTRATOR' ? 'CRITICAL' : user.appRole === 'EMERGENCY_AUTHORITY' ? 'MODERATE' : 'ACTIVE'}>
                      {user.appRole ?? user.role}
                    </Badge>
                    <span className="text-[9px] text-slate-600">{user.is_active ? 'Session active' : 'Account inactive'}</span>
                  </div>
                </div>
                <div className="px-3 py-2 text-[9px] leading-relaxed text-slate-500">
                  {roleDescription}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                  className="flex w-full items-center gap-2 border-t border-white/[0.07] px-3 py-2.5 text-left text-[11px] font-medium text-slate-300 transition hover:bg-red-500/10 hover:text-red-300"
                >
                  <LogOut size={13} />
                  Sign out
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={openLogin}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-2 text-[10px] font-semibold uppercase tracking-wider text-cyan-300 transition hover:bg-cyan-500/15',
            )}
          >
            <UserRound size={13} />
            <span className="hidden sm:inline">Sign in</span>
            <ShieldCheck size={12} className="sm:hidden" />
          </button>
        )}
      </div>
    </header>
  );
}
