import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import ProjectCard from '../components/ProjectCard';
import { useProjects } from '../components/Sidebar';

export default function Projects() {
  const projects = useProjects();
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const list = projects.filter((p) => (tab === 'all' || p.mine) && p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">项目</h1>
        <div className="flex rounded-full bg-white p-1 text-sm ring-1 ring-line">
          {([['all', '全部'], ['mine', '我的']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`rounded-full px-3 py-1 ${tab === k ? 'bg-ink text-white' : 'text-mute hover:text-ink'}`}>{label}</button>
          ))}
        </div>
        <div className="flex-1" />
        <label className="flex items-center gap-2 rounded-full bg-white px-3 py-2 ring-1 ring-line">
          <Search className="h-4 w-4 text-mute" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索项目" className="w-48 bg-transparent text-sm outline-none" />
        </label>
        <Link to="/" className="flex items-center gap-1 rounded-full bg-ink px-4 py-2 text-sm text-white"><Plus className="h-4 w-4" />新建</Link>
      </div>
      {list.length === 0 ? (
        <div className="rounded-3xl bg-white py-20 text-center text-sm text-mute ring-1 ring-line">
          {projects.length && tab === 'all' ? '没有匹配的项目' : '还没有项目，回到首页输入一个想法开始吧'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{list.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
