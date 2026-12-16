import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import ProjectCard from '../components/ProjectCard';
import { useProjects } from '../components/Sidebar';

export default function Projects() {
  const projects = useProjects();
  const [q, setQ] = useState('');
  const list = projects.filter((p) => p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">项目</h1>
        <div className="flex-1" />
        <label className="flex items-center gap-2 rounded-full bg-white px-3 py-2 ring-1 ring-line">
          <Search className="h-4 w-4 text-mute" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索项目" className="w-48 bg-transparent text-sm outline-none" />
        </label>
        <Link to="/" className="flex items-center gap-1 rounded-full bg-ink px-4 py-2 text-sm text-white"><Plus className="h-4 w-4" />新建</Link>
      </div>
      {list.length === 0 ? (
        <div className="rounded-3xl bg-white py-20 text-center text-sm text-mute ring-1 ring-line">
          {projects.length ? '没有匹配的项目' : '还没有项目，回到首页输入一个想法开始吧'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{list.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      )}
    </div>
  );
}
