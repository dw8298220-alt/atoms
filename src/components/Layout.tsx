import { Link, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { KeyRound, Menu } from 'lucide-react';
import { hasKey, openSettings, useSettings } from '../lib/settings';
import Sidebar from './Sidebar';
import Logo from './Logo';

export default function Layout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('atoms-demo:side') === '0');
  const [drawer, setDrawer] = useState(false);
  const loc = useLocation();
  const settings = useSettings();
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('atoms-demo:side', c ? '1' : '0');
      return !c;
    });
  };

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setDrawer(false), [loc.pathname]);

  return (
    <div className="flex h-full bg-side">
      {/* Desktop: docked sidebar. */}
      <div className="hidden md:flex">
        <Sidebar collapsed={collapsed} onToggle={toggle} />
      </div>

      {/* Mobile: slide-in drawer. */}
      <div className={`fixed inset-0 z-40 md:hidden ${drawer ? '' : 'pointer-events-none'}`} aria-hidden={!drawer}>
        <div onClick={() => setDrawer(false)}
          className={`absolute inset-0 bg-black/30 transition-opacity ${drawer ? 'opacity-100' : 'opacity-0'}`} />
        <div className={`absolute inset-y-0 left-0 shadow-xl transition-transform duration-200 ${drawer ? 'translate-x-0' : '-translate-x-full'}`}>
          <Sidebar collapsed={false} overlay onToggle={() => setDrawer(false)} />
        </div>
      </div>

      <main className="relative my-0 flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas md:my-2 md:mr-2 md:rounded-2xl md:ring-1 md:ring-black/[.03]">
        <header className="flex shrink-0 items-center gap-1 border-b border-black/5 px-2 py-1.5 md:hidden">
          <button onClick={() => setDrawer(true)} className="rounded-lg p-2 hover:bg-black/5" aria-label="打开菜单">
            <Menu className="h-5 w-5" />
          </button>
          <Link to="/"><Logo /></Link>
          <div className="flex-1" />
          <button onClick={() => openSettings()} aria-label="模型设置"
            className="flex max-w-[45%] items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs ring-1 ring-line">
            <KeyRound className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{hasKey(settings) ? settings.model : '模型设置'}</span>
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${hasKey(settings) ? 'bg-emerald-500' : 'bg-rose-500'}`} />
          </button>
        </header>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
