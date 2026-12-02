import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AlertTriangle, Github, ShieldCheck, Waves } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { LoginModal } from '@/components/LoginModal';
import { RealtimeBridge } from '@/components/RealtimeBridge';

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-navy-950">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:border focus:border-cyan-500/40 focus:bg-navy-900 focus:px-3 focus:py-2 focus:text-[11px] focus:font-semibold focus:text-cyan-300 focus:shadow-xl"
      >
        Skip to main content
      </a>
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top_right,rgba(8,145,178,0.08),transparent_50%),radial-gradient(ellipse_at_bottom_left,rgba(30,64,175,0.06),transparent_50%)]" />
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="relative z-10 lg:pl-[264px]">
        <TopBar onMenu={() => setSidebarOpen(true)} />
        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1600px] px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          <div className="animate-fade-up">
            <Outlet />
          </div>

          <footer className="mt-10 border-t border-white/[0.06] pb-4 pt-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex max-w-3xl gap-2.5">
                <div className="mt-0.5 rounded-md border border-orange-500/20 bg-orange-500/[0.07] p-1.5 text-orange-400">
                  <AlertTriangle size={13} />
                </div>
                <p className="text-[10px] leading-relaxed text-slate-500">
                  <span className="font-semibold uppercase tracking-wider text-orange-400/80">Academic project notice &mdash; </span>
                  FloodSafe is an academic flood-risk management project. Demonstration data and simulations are used where
                  live integrations are unavailable. It is not an operational emergency-warning system.
                </p>
              </div>
              <div className="flex items-center gap-4 text-[9px] uppercase tracking-[0.16em] text-slate-600">
                <span className="flex items-center gap-1.5">
                  <Waves size={12} className="text-cyan-600" />
                  FloodSafe v1.0
                </span>
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={12} className="text-cyan-600" />
                  JWT secured
                </span>
                <span className="flex items-center gap-1.5">
                  <Github size={12} className="text-cyan-600" />
                  B.Tech CSE
                </span>
              </div>
            </div>
          </footer>
        </main>
      </div>
      <LoginModal />
      <RealtimeBridge />
    </div>
  );
}
