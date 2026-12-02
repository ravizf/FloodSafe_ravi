import { NavLink, useLocation } from 'react-router-dom';
import {
  Activity,
  BrainCircuit,
  Database,
  LayoutDashboard,
  Map,
  Megaphone,
  Network,
  Radio,
  ShieldCheck,
  Siren,
  Users,
  Waves,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { useAuth } from '@/hooks/useAuth';

interface NavigationItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const sections: { title: string; items: NavigationItem[] }[] = [
  {
    title: 'Command',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/map', label: 'Tactical GIS Map', icon: Map },
      { to: '/telemetry', label: 'Basin Telemetry', icon: Radio },
    ],
  },
  {
    title: 'Analysis',
    items: [
      { to: '/prediction', label: 'Flood Prediction', icon: BrainCircuit },
      { to: '/simulator', label: 'Surge Simulator', icon: Activity },
    ],
  },
  {
    title: 'Response',
    items: [
      { to: '/operations', label: 'Emergency Operations', icon: Siren },
      { to: '/advisories', label: 'CAP Advisories', icon: Megaphone },
    ],
  },
  {
    title: 'Public safety',
    items: [{ to: '/community', label: 'Community Safety', icon: Users }],
  },
  {
    title: 'System',
    items: [
      { to: '/data', label: 'Data Management', icon: Database },
      { to: '/architecture', label: 'System Architecture', icon: Network },
    ],
  },
];

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const location = useLocation();
  const { user, openLogin, logout } = useAuth();

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={onClose} />}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-white/[0.06] bg-navy-950/95 transition-transform duration-200 lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-20 items-center justify-between border-b border-white/[0.06] px-5">
          <NavLink to="/" onClick={onClose} aria-label="FloodSafe dashboard" className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/25 bg-cyan-500/10 text-cyan-300 shadow-glow">
              <Waves size={22} />
              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
            </div>
            <div>
              <div className="text-[17px] font-bold tracking-[0.18em] text-white">
                FLOOD<span className="text-cyan-400">SAFE</span>
              </div>
              <div className="text-[8px] font-medium uppercase tracking-[0.09em] text-slate-500">
                Urban Disaster Intelligence
              </div>
            </div>
          </NavLink>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-white/5 lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 py-4">
          {sections.map((section) => (
            <div key={section.title} className="mb-4">
              <p className="mb-1.5 px-3 text-[9px] font-semibold uppercase tracking-[0.2em] text-slate-600">{section.title}</p>
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const isActive = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onClose}
                      className={cn(
                        'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[12px] font-medium transition',
                        isActive
                          ? 'bg-cyan-500/[0.09] text-cyan-300'
                          : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
                      )}
                    >
                      {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-cyan-400" />}
                      <item.icon size={16} className={cn(isActive ? 'text-cyan-400' : 'text-slate-500 group-hover:text-slate-300')} />
                      <span className="flex-1">{item.label}</span>
                      {isActive && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-cyan-400" />}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/[0.06] p-3">
          {user ? (
            <div className="rounded-xl border border-white/[0.06] bg-navy-900/70 p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/10 font-mono text-[10px] font-bold text-cyan-300">
                  {user.full_name
                    .split(' ')
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-slate-200">{user.full_name}</p>
                  <p className="text-[9px] uppercase tracking-wider text-cyan-500">{user.appRole ?? user.role}</p>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  title={`Sign out ${user.username}`}
                  className="rounded-md px-1.5 py-1 text-[9px] font-medium text-slate-500 transition hover:bg-red-500/10 hover:text-red-400"
                >
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={openLogin}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/[0.05] px-3 py-2.5 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/10"
            >
              <ShieldCheck size={14} />
              Operator sign-in
            </button>
          )}
          <div className="mt-2.5 flex items-center justify-center gap-1.5 text-[8px] uppercase tracking-[0.18em] text-slate-600">
            <span className="h-1 w-1 rounded-full bg-orange-500" />
            Demonstration environment
          </div>
        </div>
      </aside>
    </>
  );
}
