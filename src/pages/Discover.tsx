import { useEffect, useState } from 'react';
import ProjectCard from '../components/ProjectCard';
import { api } from '../lib/api';
import type { ProjectSummary } from '../shared/protocol';

export default function Discover() {
  const [items, setItems] = useState<ProjectSummary[]>([]);
  useEffect(() => void api.listTemplates().then(setItems).catch(() => {}), []);
  return (
    <div className="mx-auto max-w-[1100px] px-5 py-8">
      <h1 className="mb-1 text-2xl font-semibold">资源 · 模板</h1>
      <p className="mb-6 text-sm text-mute">无需 API Key 即可打开体验；点「使用」复制到你的项目后，可以继续让智能体修改。</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">{items.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
    </div>
  );
}
