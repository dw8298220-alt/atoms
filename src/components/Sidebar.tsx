import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  Compass,
  FolderKanban,
  Home,
  KeyRound,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Settings,
  Trash2,
} from 'lucide-react';
import Logo, { LogoMark } from './Logo';
import { api, onProjectsChanged, projectsChanged } from '../lib/api';
import { hasKey, openSettings, useSettings } from '../lib/settings';
import type { ProjectSummary } from '../shared/protocol';
import { toast } from './Toaster';

const NAV = [
  { to: '/', label: '首页', icon: Home },
  { to: '/discover', label: '资源', icon: Compass },
  { to: '/projects', label: '项目', icon: FolderKanban },
];

export function useProjects() {
  const [items, setItems] = useState<ProjectSummary[]>([]);
  useEffect(() => {
    const load = () => api.listProjects().then(setItems).catch(() => {});
    load();
    return onProjectsChanged(load);
  }, []);
  return items;
}

export default function Sidebar({ collapsed, onToggle, overlay }: { collapsed: boolean; onToggle: () => void; overlay?: boolean }) {
  const projects = useProjects();
  const settings = useSettings();
  const nav = useNavigate();
  const loc = useLocation();
  const [menu, setMenu] = useState<string | null>(null);

  if (collapsed && !overlay) {
    return (
      <aside className="hidden w-[60px] shrink-0 flex-col items-center gap-2 py-4 md:flex">
        <button onClick={onToggle} className="group relative mb-3 rounded-lg p-1.5 hover:bg-black/5" title="展开侧边栏">
          <LogoMark className="h-7 w-7 group-hover:opacity-0" />
          <PanelLeft className="absolute inset-0 m-auto h-5 w-5 opacity-0 group-hover:opacity-100" />
        </button>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end title={n.label}
            className={({ isActive }) => `rounded-xl p-2.5 ${isActive ? 'bg-black/[.07]' : 'hover:bg-black/5'}`}>
            <n.icon className="h-5 w-5" strokeWidth={1.7} />
          </NavLink>
        ))}
        <div className="flex-1" />
        <button onClick={() => openSettings()} className="rounded-xl p-2.5 hover:bg-black/5" title="模型设置">
          <Settings className="h-5 w-5" strokeWidth={1.7} />
        </button>
      </aside>
    );
  }

  async function rename(p: ProjectSummary) {
    setMenu(null);
    const title = prompt('重命名项目', p.title)?.trim();
    if (!title) return;
    await api.rename(p.id, title);
    projectsChanged();
  }
  async function remove(p: ProjectSummary) {
    setMenu(null);
    if (!confirm(`确定删除「${p.title}」？此操作不可恢复。`)) return;
    await api.remove(p.id);
    projectsChanged();
    toast('已删除项目');
    if (loc.pathname.includes(p.id)) nav('/');
  }

  return (
    <aside className="flex h-full w-[256px] shrink-0 flex-col bg-side px-2.5 pt-3 pb-3">
      <div className="mb-3 flex items-center justify-between px-2">
        <Link to="/"><Logo /></Link>
        <button onClick={onToggle} className="rounded-lg p-1.5 text-zinc-500 hover:bg-black/5" title="收起侧边栏">
          <PanelLeft className="h-[18px] w-[18px]" />
        </button>
      </div>

      <button className="mb-3 flex items-center gap-2.5 rounded-xl border border-line bg-white/60 px-2.5 py-2 text-left text-sm hover:bg-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#8b93e8] text-xs font-semibold text-white">G</span>
        <span className="flex-1 truncate">访客的工作区</span>
        <ChevronDown className="h-4 w-4 text-zinc-500" />
      </button>

      <nav className="space-y-0.5">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end
            className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-[15px] transition ${isActive ? 'bg-black/[.07] font-medium' : 'hover:bg-black/5'}`}>
            <n.icon className="h-[18px] w-[18px]" strokeWidth={1.7} /> {n.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-6 mb-1 px-3 text-xs text-mute">最近</div>
      <div className="scroll-thin -mx-1 flex-1 overflow-y-auto px-1">
        {projects.length === 0 && <div className="px-3 py-2 text-sm text-mute">还没有项目</div>}
        {projects.slice(0, 30).map((p) => (
          <div key={p.id} className="group relative">
            <NavLink to={`/chat/${p.id}`}
              className={({ isActive }) => `block truncate rounded-xl px-3 py-2 pr-8 text-[14px] ${isActive ? 'bg-black/[.07]' : 'hover:bg-black/5'}`}>
              {p.title}
            </NavLink>
            <button onClick={() => setMenu(menu === p.id ? null : p.id)}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-md p-1 text-zinc-500 opacity-0 group-hover:opacity-100 hover:bg-black/5" title="更多操作">
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menu === p.id && (
              <div className="absolute right-0 z-20 mt-1 w-32 rounded-xl bg-white p-1 text-sm shadow-lg ring-1 ring-black/5" onMouseLeave={() => setMenu(null)}>
                <button onClick={() => rename(p)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><Pencil className="h-3.5 w-3.5" />重命名</button>
                <button onClick={() => remove(p)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" />删除</button>
              </div>
            )}
          </div>
        ))}
      </div>

      <button onClick={() => openSettings()}
        className="mt-2 flex items-center gap-3 rounded-2xl bg-white px-3 py-3 text-left shadow-[0_1px_2px_rgba(0,0,0,.05)] ring-1 ring-black/5 hover:ring-black/10">
        <KeyRound className="h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">{hasKey(settings) ? '模型已连接' : '配置你的 API Key'}</div>
          <div className="truncate text-xs text-mute">{hasKey(settings) ? settings.model : 'Key 仅保存在本浏览器'}</div>
        </div>
        <span className={`h-2 w-2 rounded-full ${hasKey(settings) ? 'bg-emerald-500' : 'bg-rose-500'}`} />
      </button>
    </aside>
  );
}
