import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, KeyRound, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { parseWorkspaceInput, setWorkspaceId, workspaceId } from '../lib/settings';
import { projectsChanged } from '../lib/api';
import { toast } from './Toaster';

/**
 * No sign-up: projects belong to an anonymous workspace id stored in this
 * browser. This menu lets users export it as a recovery link and restore it
 * after clearing site data or on another device.
 */
export default function WorkspaceMenu() {
  const [open, setOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [input, setInput] = useState('');
  const [copied, setCopied] = useState(false);
  const id = workspaceId();
  const link = `${location.origin}/?ws=${id}`;

  useEffect(() => {
    if (sessionStorage.getItem('atoms-demo:ws-restored')) {
      sessionStorage.removeItem('atoms-demo:ws-restored');
      // Defer: the Toaster mounts after the sidebar, so let it subscribe first.
      setTimeout(() => toast('已恢复工作区，项目已找回'), 300);
    }
  }, []);

  function copy() {
    navigator.clipboard.writeText(link).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast('恢复链接已复制，请妥善保存');
    });
  }

  function restore() {
    const next = parseWorkspaceInput(input);
    if (!next) return toast('无效的恢复链接或工作区 ID', 'err');
    if (next === id) return toast('已经是当前工作区');
    setWorkspaceId(next);
    setRestoreOpen(false);
    setOpen(false);
    setInput('');
    projectsChanged();
    toast('已切换到该工作区');
    location.assign('/projects');
  }

  return (
    <div className="relative mb-3">
      <button onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-white/60 px-2.5 py-2 text-left text-sm hover:bg-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#8b93e8] text-xs font-semibold text-white">G</span>
        <span className="flex-1 truncate">访客的工作区</span>
        <ChevronDown className={`h-4 w-4 text-zinc-500 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="fade-up absolute top-12 right-0 left-0 z-30 rounded-2xl bg-white p-3 shadow-xl ring-1 ring-black/5" onMouseLeave={() => !restoreOpen && setOpen(false)}>
          <div className="mb-2 text-xs text-mute">无需注册，项目保存在这个匿名工作区中。清除浏览器缓存或换设备前，请先保存恢复链接。</div>
          <div className="mb-2 flex items-center gap-1.5 rounded-lg bg-zinc-50 px-2 py-1.5">
            <KeyRound className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-600">{id}</code>
          </div>
          <button onClick={copy} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-zinc-100">
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />} 复制恢复链接
          </button>
          <button onClick={() => setRestoreOpen(true)} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm hover:bg-zinc-100">
            <RotateCcw className="h-4 w-4" /> 恢复其他工作区…
          </button>
          <div className="mt-2 flex gap-1.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[11px] leading-relaxed text-amber-800">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            恢复链接相当于登录凭证，拿到它的人可以修改你的项目，请勿公开分享。分享作品请用「分享」按钮。
          </div>
        </div>
      )}

      {restoreOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onMouseDown={() => setRestoreOpen(false)}>
          <div className="fade-up w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-lg font-semibold">恢复工作区</h2>
              <button onClick={() => setRestoreOpen(false)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100"><X className="h-5 w-5" /></button>
            </div>
            <p className="mb-4 text-sm text-mute">粘贴之前保存的恢复链接或工作区 ID，即可找回其中的全部项目。</p>
            <input autoFocus value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && restore()}
              placeholder="https://…/?ws=… 或工作区 ID"
              className="mb-4 w-full rounded-xl border border-line px-3 py-2.5 font-mono text-xs outline-none focus:border-zinc-400" />
            <p className="mb-4 text-xs text-mute">提示：当前工作区 ID 会被替换，切换前可先复制当前的恢复链接。</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRestoreOpen(false)} className="rounded-full border border-line px-4 py-2 text-sm hover:bg-zinc-50">取消</button>
              <button onClick={restore} disabled={!input.trim()} className="rounded-full bg-ink px-5 py-2 text-sm text-white disabled:opacity-40">恢复</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
