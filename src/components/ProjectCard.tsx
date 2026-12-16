import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Loader2 } from 'lucide-react';
import SandboxFrame from './SandboxFrame';
import { api, projectsChanged } from '../lib/api';
import type { FileMap, ProjectSummary } from '../shared/protocol';
import { toast } from './Toaster';

function timeAgo(ts: number) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return '刚刚';
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  return `${Math.floor(s / 86400)} 天前`;
}

/** Live, lazily-mounted thumbnail of a project's current version. */
function Thumb({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [files, setFiles] = useState<FileMap | null>(null);
  const [scale, setScale] = useState(0.25);

  useEffect(() => {
    const el = box.current!;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '200px' });
    io.observe(el);
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 1280));
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    if (visible) api.getFiles(id).then((r) => setFiles(r.files)).catch(() => setFiles({}));
  }, [visible, id]);

  return (
    <div ref={box} className="relative aspect-[16/10] overflow-hidden rounded-xl bg-zinc-100">
      {files && Object.keys(files).length > 0 ? (
        <SandboxFrame files={files} storageKey={`thumb-${id}`} className="pointer-events-none absolute top-0 left-0 origin-top-left"
          style={{ width: 1280, height: 800, transform: `scale(${scale})` }} />
      ) : (
        <div className="flex h-full items-center justify-center text-xs text-mute">
          {files ? '暂无预览' : <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
      )}
    </div>
  );
}

export default function ProjectCard({ p }: { p: ProjectSummary }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);

  async function remix(e: React.MouseEvent) {
    e.stopPropagation();
    setBusy(true);
    try {
      const { id } = await api.remix(p.id);
      projectsChanged();
      toast('已复制到你的项目');
      nav(`/chat/${id}`);
    } catch (err: any) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div onClick={() => nav(p.isTemplate ? `/share/${p.id}` : `/chat/${p.id}`)}
      className="group cursor-pointer rounded-2xl p-2 transition hover:bg-white hover:shadow-[0_6px_24px_-12px_rgba(0,0,0,.2)]">
      <Thumb id={p.id} />
      <div className="flex items-start gap-2 px-1 pt-2.5 pb-1">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-medium">{p.title}</div>
          <div className="truncate text-xs text-mute">{p.isTemplate ? p.description : `${p.mine === false ? '共享 · ' : ''}v${p.currentVersion} · ${timeAgo(p.updatedAt)}`}</div>
        </div>
        {(p.isTemplate || p.mine === false) && (
          <button onClick={remix} disabled={busy}
            className="flex shrink-0 items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs text-white opacity-0 transition group-hover:opacity-100">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Copy className="h-3 w-3" />} 使用
          </button>
        )}
      </div>
    </div>
  );
}
