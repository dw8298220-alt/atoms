import { Outlet } from 'react-router-dom';
import { useState } from 'react';
import Sidebar from './Sidebar';

export default function Layout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('atoms-demo:side') === '0');
  const toggle = () => {
    setCollapsed((c) => {
      localStorage.setItem('atoms-demo:side', c ? '1' : '0');
      return !c;
    });
  };
  return (
    <div className="flex h-full bg-side">
      <Sidebar collapsed={collapsed} onToggle={toggle} />
      <main className="relative my-0 flex-1 overflow-hidden md:my-2 md:mr-2 md:rounded-2xl md:bg-canvas md:ring-1 md:ring-black/[.03]">
        <div className="scroll-thin h-full overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
