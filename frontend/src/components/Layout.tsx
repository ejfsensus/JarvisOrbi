import { DesktopOrbi } from './Orbi/DesktopOrbi';
import { useActivity, settleSuccess } from '../lib/orbi/activity';
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { ApprovalBell } from './ApprovalBell';
import { Sidebar } from './Sidebar/Sidebar';
import { SystemPulse } from './SystemPulse';
import { useAppStore } from '../lib/store';
import { checkHealth } from '../lib/api';

export function Layout() {
  const location = useLocation();
  const theme = useAppStore((s) => s.settings.theme);
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    if (theme !== 'system') return;
    const preference = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(preference.matches);
    sync();
    preference.addListener(sync);
    return () => preference.removeListener(sync);
  }, [theme]);
  const enabled = useAppStore((s) => s.settings.orbiChat);
  const paused = useAppStore((s) => s.settings.orbiPaused);
  const orbi = enabled && location.pathname === '/';
  useEffect(() => {
    if (!orbi) return;
    const narrow = matchMedia('(max-width: 1039px)');
    const mobile = matchMedia('(max-width: 767px)');
    const fit = () => {
      const store = useAppStore.getState();
      if (narrow.matches) store.setSystemPanelOpen(false);
      if (mobile.matches) store.setSidebarOpen(false);
    };
    fit();
    narrow.addListener(fit);
    mobile.addListener(fit);
    return () => {
      narrow.removeListener(fit);
      mobile.removeListener(fit);
    };
  }, [orbi]);

  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const apiReachable = useActivity((s) => s.reachable);

  useEffect(() => {
    let generation = 0;
    const check = async () => {
      const mine = ++generation;
      const reachable = await checkHealth();
      if (mine !== generation) return;
      if (!reachable) settleSuccess();
      useActivity.setState({ reachable });
    };
    check();
    const interval = setInterval(check, 30000);
    const onFocus = () => check();
    window.addEventListener('focus', onFocus);
    return () => {
      generation++;
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const navigate = useNavigate();

  return (
    <div data-sidebar={sidebarOpen} data-system-dark={theme === 'system' && systemDark} data-orbi={orbi ? (paused ? 'paused' : 'active') : undefined}
      className="flex flex-col h-full w-full overflow-hidden relative" style={{ paddingTop: '3px' }}>
      <div className="hud-backdrop" aria-hidden="true" />
      <SystemPulse apiReachable={apiReachable} />
      <ApprovalBell />
      <DesktopOrbi />

      {/* Health check banner */}
      {apiReachable === false && (
        <div
          className="flex items-center gap-3 px-4 py-2 text-sm shrink-0"
          style={{
            background: 'color-mix(in srgb, var(--color-error) 8%, transparent)',
            borderBottom: '1px solid color-mix(in srgb, var(--color-error) 15%, transparent)',
            color: 'var(--color-text)',
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ background: 'var(--color-error)' }}
          />
          <span>Cannot reach OpenJarvis backend</span>
          <button
            onClick={() => navigate('/settings')}
            className="text-sm underline cursor-pointer ml-auto shrink-0"
            style={{ color: 'var(--color-accent)' }}
          >
            Change URL
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0 relative z-10">
        <Sidebar />
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/40 md:hidden"
            onClick={() => useAppStore.getState().setSidebarOpen(false)}
          />
        )}
        <main className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden" style={{ background: 'transparent' }}>
          <div className="flex-1 flex flex-col min-w-0 min-h-0 relative z-[2]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
