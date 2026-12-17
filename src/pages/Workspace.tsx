import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  History,
  Loader2,
  Monitor,
  MoreHorizontal,
  MousePointerClick,
  Pencil,
  RotateCw,
  Smartphone,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import Composer from '../components/Composer';
import MessageItem, { type LiveAgent } from '../components/MessageItem';
import SandboxFrame, { clearSandboxStorage, type SandboxError } from '../components/SandboxFrame';
import CodeView from '../components/CodeView';
import Sidebar from '../components/Sidebar';
import { LogoMark } from '../components/Logo';
import { toast } from '../components/Toaster';
import { api, projectsChanged, streamChat } from '../lib/api';
import { hasKey, openSettings } from '../lib/settings';
import {
  parseAgentOutput,
  type BuildMode,
  type ChatMessage,
  type FileMap,
  type ProjectDetail,
  type SelectedElement,
  type VersionInfo,
} from '../shared/protocol';

export default function Workspace({ readOnly = false }: { readOnly?: boolean }) {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [files, setFiles] = useState<FileMap>({});
  const [versions, setVersions] = useState<VersionInfo[]>([]);
  const [viewing, setViewing] = useState<{ n: number; files: FileMap } | null>(null);
  const [live, setLive] = useState<LiveAgent[]>([]);
  const [running, setRunning] = useState(false);
  const [streamErr, setStreamErr] = useState('');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<BuildMode>('build');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [reloadKey, setReloadKey] = useState(0);
  const [picking, setPicking] = useState(false);
  const [selection, setSelection] = useState<SelectedElement | null>(null);
  const [sbxError, setSbxError] = useState<SandboxError | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
  const [mobilePane, setMobilePane] = useState<'chat' | 'preview'>('chat');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [titleMenu, setTitleMenu] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastPrompt = useRef<{ prompt: string; selection: SelectedElement | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const p = await api.getProject(id);
      setProject(p);
      setMessages(p.messages);
      setFiles(p.files);
      setVersions(p.versions);
      setMode(p.mode);
      setLoadErr('');
      return p;
    } catch (e: any) {
      setLoadErr(e.message);
      return null;
    }
  }, [id]);

  useEffect(() => {
    setViewing(null);
    setLive([]);
    setSelection(null);
    setSbxError(null);
    load().then((p) => {
      const pendingKey = `atoms-demo:pending:${id}`;
      const pending = sessionStorage.getItem(pendingKey);
      if (p && pending && !readOnly) {
        sessionStorage.removeItem(pendingKey);
        const { prompt, mode } = JSON.parse(pending);
        send(prompt, mode, null);
      }
    });
    return () => abortRef.current?.abort();
  }, [id]);

  // auto-scroll while streaming unless the user scrolled up
  useEffect(() => {
    const el = scrollRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, live]);

  const liveAlex = live.find((l) => l.agent === 'alex');
  const liveParsed = useMemo(() => (liveAlex ? parseAgentOutput(liveAlex.text) : null), [liveAlex?.text]);
  const streamingPath = liveParsed?.files.find((f) => !f.done)?.path ?? null;

  // Files shown in the code tab: latest + whatever Alex is typing right now.
  const codeFiles = useMemo(() => {
    if (viewing) return viewing.files;
    if (!liveParsed?.files.length) return files;
    const next = { ...files };
    for (const f of liveParsed.files) next[f.path] = f.content;
    return next;
  }, [files, liveParsed, viewing]);
  const previewFiles = viewing?.files ?? files;
  const latestN = versions.at(-1)?.n ?? 0;

  useEffect(() => {
    if (streamingPath) setTab('code');
  }, [!!streamingPath]);

  async function send(prompt: string, sendMode: BuildMode, sel: SelectedElement | null) {
    if (!hasKey()) {
      setInput(prompt);
      return openSettings('需要先配置模型 API Key，智能体团队才能开始工作。');
    }
    lastPrompt.current = { prompt, selection: sel };
    setRunning(true);
    setStreamErr('');
    setViewing(null);
    setPicking(false);
    stick.current = true;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      await streamChat(
        id,
        { prompt, mode: sendMode, selection: sel },
        (ev) => {
          switch (ev.type) {
            case 'user':
              setMessages((m) => [...m, ev.message]);
              break;
            case 'title':
              setProject((p) => (p ? { ...p, title: ev.title } : p));
              projectsChanged();
              break;
            case 'agent_start':
              setLive((l) => [...l, { id: ev.id, agent: ev.agent, text: '' }]);
              break;
            case 'thinking':
              setLive((l) => l.map((x) => (x.id === ev.id ? { ...x, thinking: (x.thinking ?? '') + ev.text } : x)));
              break;
            case 'delta':
              setLive((l) => l.map((x) => (x.id === ev.id ? { ...x, text: x.text + ev.text } : x)));
              break;
            case 'agent_end':
              setLive((l) => l.filter((x) => x.id !== ev.message.id));
              setMessages((m) => [...m, ev.message]);
              break;
            case 'version':
              setFiles(ev.files);
              setVersions((v) => [...v, ev.version]);
              setSbxError(null);
              setTab('preview');
              setMobilePane('preview');
              break;
            case 'error':
              setStreamErr(ev.message);
              break;
          }
        },
        ctrl.signal,
      );
    } catch (e: any) {
      if (e?.name !== 'AbortError') setStreamErr(e.message);
    } finally {
      setRunning(false);
      setLive([]);
      abortRef.current = null;
      if (ctrl.signal.aborted) setTimeout(load, 300); // pick up the partial message the server saved
      projectsChanged();
    }
  }

  function submit(att: string) {
    const prompt = input.trim() + att;
    if (!prompt) return;
    setInput('');
    const sel = selection;
    setSelection(null);
    send(prompt, mode, sel);
  }

  function fixError() {
    if (!sbxError) return;
    send(
      `预览出现${sbxError.kind === 'compile' ? '编译' : '运行时'}错误，请定位原因并修复：\n${sbxError.file ? `文件：${sbxError.file}\n` : ''}${sbxError.message}\n${sbxError.stack ?? ''}`.trim(),
      'build',
      null,
    );
  }

  async function viewVersion(n: number) {
    setHistoryOpen(false);
    if (n === latestN) return setViewing(null);
    const r = await api.getVersion(id, n);
    setViewing({ n, files: r.files });
    setTab('preview');
  }

  async function restore(n: number) {
    try {
      const r = await api.restore(id, n);
      setFiles(r.files);
      setVersions((v) => [...v, r.version]);
      setViewing(null);
      toast(`已恢复到 v${n}（保存为 v${r.version.n}）`);
    } catch (e: any) {
      toast(e.message, 'err');
    }
  }

  async function saveManual(next: FileMap) {
    const r = await api.saveFiles(id, next, '手动编辑代码');
    setFiles(next);
    setVersions((v) => [...v, r.version]);
    toast(`已保存为 v${r.version.n}`);
  }

  async function remix() {
    try {
      const r = await api.remix(id);
      projectsChanged();
      toast('已复制到你的工作区，可以继续对话修改');
      nav(`/chat/${r.id}`);
    } catch (e: any) {
      toast(e.message, 'err');
    }
  }

  async function rename() {
    setTitleMenu(false);
    const t = window.prompt('项目名称', project?.title)?.trim();
    if (!t) return;
    await api.rename(id, t);
    setProject((p) => (p ? { ...p, title: t } : p));
    projectsChanged();
  }

  function copyLink(path: string, label: string) {
    const url = `${location.origin}${path}`;
    navigator.clipboard.writeText(url).then(() => toast(`${label}链接已复制`));
    return url;
  }

  const lastAlex = [...messages].reverse().find((m) => m.agent === 'alex');
  const suggestions = !running && lastAlex ? parseAgentOutput(lastAlex.content).suggestions : [];
  const canEdit = !readOnly && !!project?.canEdit;
  const hasFiles = Object.keys(previewFiles).length > 0;

  if (loadErr)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-mute">
        {loadErr}
        <Link to="/" className="rounded-full bg-ink px-4 py-2 text-sm text-white">返回首页</Link>
      </div>
    );

  return (
    <div className="flex h-full flex-col bg-canvas md:flex-row">
      {drawer && (
        <div className="fixed inset-0 z-40 flex" onMouseDown={() => setDrawer(false)}>
          <div className="h-full shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
            <Sidebar collapsed={false} overlay onToggle={() => setDrawer(false)} />
          </div>
          <div className="flex-1 bg-black/20" />
        </div>
      )}

      {/* ---------------- chat pane ---------------- */}
      <section
        className={`flex min-h-0 flex-col ${chatOpen ? 'md:w-[min(42%,560px)] md:min-w-[380px]' : 'md:hidden'} ${mobilePane === 'chat' ? 'flex-1' : 'hidden md:flex'} md:flex-none`}>
        <header className="flex h-14 shrink-0 items-center gap-2 px-3">
          <button onClick={() => setDrawer(true)} className="rounded-lg p-1.5 hover:bg-black/5" title="展开侧边栏"><LogoMark className="h-7 w-7" /></button>
          <div className="relative min-w-0">
            <button onClick={() => canEdit && setTitleMenu(!titleMenu)} className="flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-1 hover:bg-black/5">
              <span className="truncate text-[16px] font-medium">{project?.title ?? '加载中…'}</span>
              {canEdit && <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />}
            </button>
            {titleMenu && (
              <div className="absolute top-10 left-0 z-30 w-40 rounded-xl bg-white p-1 text-sm shadow-lg ring-1 ring-black/5" onMouseLeave={() => setTitleMenu(false)}>
                <button onClick={rename} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><Pencil className="h-3.5 w-3.5" />重命名</button>
                <button onClick={remix} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><Copy className="h-3.5 w-3.5" />创建副本</button>
              </div>
            )}
          </div>
          {readOnly && <span className="rounded-md bg-zinc-200/70 px-1.5 py-0.5 text-[11px] text-zinc-600">只读</span>}
          <div className="flex-1" />
          <div className="relative">
            <button onClick={() => setHistoryOpen(!historyOpen)} className="rounded-lg p-2 text-zinc-600 hover:bg-black/5" title="版本历史"><History className="h-[18px] w-[18px]" /></button>
            {historyOpen && (
              <div className="absolute top-10 right-0 z-30 w-72 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-black/5" onMouseLeave={() => setHistoryOpen(false)}>
                <div className="px-3 pt-1.5 pb-1 text-xs text-mute">版本历史（{versions.length}）</div>
                <div className="scroll-thin max-h-80 overflow-y-auto">
                  {versions.length === 0 && <div className="px-3 py-4 text-sm text-mute">暂无版本</div>}
                  {[...versions].reverse().map((v) => (
                    <button key={v.n} onClick={() => viewVersion(v.n)}
                      className={`flex w-full items-start gap-2 rounded-xl px-3 py-2 text-left hover:bg-zinc-50 ${(viewing?.n ?? latestN) === v.n ? 'bg-zinc-100' : ''}`}>
                      <span className="mt-0.5 rounded bg-zinc-200 px-1.5 text-[11px] font-medium">v{v.n}</span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[13px]">{v.summary}</span>
                        <span className="text-[11px] text-mute">{new Date(v.createdAt).toLocaleString('zh-CN', { hour12: false })}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button onClick={() => setChatOpen(false)} className="hidden rounded-lg p-2 text-zinc-600 hover:bg-black/5 md:block" title="关闭聊天框"><ChevronsLeft className="h-[18px] w-[18px]" /></button>
          <button onClick={() => setMobilePane('preview')} className="rounded-lg p-2 text-zinc-600 hover:bg-black/5 md:hidden" title="预览"><Eye className="h-[18px] w-[18px]" /></button>
        </header>

        <div ref={scrollRef} onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="scroll-thin min-h-0 flex-1 space-y-7 overflow-y-auto px-4 pt-3 pb-6">
          {!project && <div className="flex justify-center pt-20"><Loader2 className="h-5 w-5 animate-spin text-mute" /></div>}
          {project && messages.length === 0 && !running && (
            <div className="pt-16 text-center text-sm text-mute">描述你想构建的应用，智能体团队会开始工作</div>
          )}
          {messages.map((m) => (
            <MessageItem key={m.id} message={m} readOnly={!canEdit} isLatestVersion={m.meta.version === latestN}
              onViewVersion={viewVersion} onRestore={restore}
              onRetry={() => lastPrompt.current ? send(lastPrompt.current.prompt, mode, lastPrompt.current.selection) : undefined} />
          ))}
          {live.map((l) => <MessageItem key={l.id} live={l} />)}
          {running && live.length === 0 && (
            <div className="flex items-center gap-2 pl-1 text-sm"><Loader2 className="h-4 w-4 animate-spin" /><span className="shimmer-text">正在召集智能体…</span></div>
          )}
          {streamErr && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
              {streamErr}
              {/Key|401|403/.test(streamErr) && <button onClick={() => openSettings()} className="ml-2 underline">检查模型设置</button>}
            </div>
          )}
        </div>

        <div className="shrink-0 px-3 pb-3">
          {suggestions.length > 0 && canEdit && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => setInput(s)} className="rounded-xl bg-[#e9e9e8] px-3 py-1.5 text-[14px] transition hover:bg-[#dededc]">{s}</button>
              ))}
            </div>
          )}
          {canEdit ? (
            <Composer value={input} onChange={setInput} onSubmit={submit} mode={mode} onModeChange={setMode}
              placeholder={selection ? '描述你想如何修改选中的元素…' : '让智能体团队实现'} running={running}
              onStop={() => abortRef.current?.abort()} selection={selection} onClearSelection={() => setSelection(null)}
              picking={picking} onPickElement={hasFiles ? () => { setPicking(!picking); setTab('preview'); setMobilePane('preview'); } : undefined} />
          ) : (
            <div className="flex items-center gap-3 rounded-[22px] bg-white px-4 py-3.5 ring-1 ring-line">
              <Sparkles className="h-5 w-5 shrink-0 text-amber-500" />
              <div className="flex-1 text-sm">这是一个{project?.isTemplate ? '模板' : '分享的'}项目。复制到你的工作区后即可继续对话修改。</div>
              <button onClick={remix} className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm text-white">Remix</button>
            </div>
          )}
        </div>
      </section>

      {/* ---------------- preview / code pane ---------------- */}
      <section className={`min-h-0 min-w-0 flex-1 flex-col pr-2 pb-2 pl-2 md:pl-0 ${mobilePane === 'preview' ? 'flex' : 'hidden md:flex'}`}>
        <header className="flex h-14 shrink-0 items-center gap-2">
          {!chatOpen && (
            <button onClick={() => setChatOpen(true)} className="hidden rounded-lg p-2 text-zinc-600 hover:bg-black/5 md:block" title="打开聊天框"><ChevronsRight className="h-[18px] w-[18px]" /></button>
          )}
          <button onClick={() => setMobilePane('chat')} className="rounded-lg p-2 text-zinc-600 hover:bg-black/5 md:hidden"><ChevronsLeft className="h-[18px] w-[18px]" /></button>
          <div className="flex items-center gap-0.5 rounded-full bg-[#ebebea] p-1">
            <button onClick={() => setTab('preview')} title="预览"
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition ${tab === 'preview' ? 'bg-white text-blue-600 shadow-sm ring-1 ring-blue-200' : 'text-zinc-600 hover:text-ink'}`}>
              <Eye className="h-4 w-4" />{tab === 'preview' && '预览'}
            </button>
            <button onClick={() => setTab('code')} title="代码"
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-sm transition ${tab === 'code' ? 'bg-white text-blue-600 shadow-sm ring-1 ring-blue-200' : 'text-zinc-600 hover:text-ink'}`}>
              <Code2 className="h-4 w-4" />{tab === 'code' && '代码'}
            </button>
            <span className="mx-0.5 h-4 w-px bg-zinc-300" />
            <div className="relative">
              <button onClick={() => setMoreOpen(!moreOpen)} className="flex h-8 w-9 items-center justify-center rounded-full text-zinc-600 hover:text-ink" title="更多"><MoreHorizontal className="h-4 w-4" /></button>
              {moreOpen && (
                <div className="absolute top-10 left-0 z-30 w-48 rounded-xl bg-white p-1 text-sm shadow-lg ring-1 ring-black/5" onMouseLeave={() => setMoreOpen(false)}>
                  <button onClick={() => { setReloadKey((k) => k + 1); setMoreOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><RotateCw className="h-3.5 w-3.5" />刷新预览</button>
                  <button onClick={() => { clearSandboxStorage(id); setReloadKey((k) => k + 1); setMoreOpen(false); toast('已清空应用本地数据'); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><X className="h-3.5 w-3.5" />清空应用数据</button>
                  <a href={`/p/${id}`} target="_blank" rel="noreferrer" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-zinc-100"><ExternalLink className="h-3.5 w-3.5" />新标签页打开</a>
                </div>
              )}
            </div>
          </div>
          {tab === 'preview' && hasFiles && (
            <div className="ml-1 hidden items-center gap-0.5 sm:flex">
              <button onClick={() => setDevice('desktop')} className={`rounded-lg p-1.5 ${device === 'desktop' ? 'bg-black/[.07]' : 'text-zinc-500 hover:bg-black/5'}`} title="桌面"><Monitor className="h-4 w-4" /></button>
              <button onClick={() => setDevice('mobile')} className={`rounded-lg p-1.5 ${device === 'mobile' ? 'bg-black/[.07]' : 'text-zinc-500 hover:bg-black/5'}`} title="手机"><Smartphone className="h-4 w-4" /></button>
              {canEdit && (
                <button onClick={() => setPicking(!picking)} title="Visual Edit：点选元素修改"
                  className={`ml-1 flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs ${picking ? 'bg-blue-50 text-blue-700' : 'text-zinc-500 hover:bg-black/5'}`}>
                  <MousePointerClick className="h-4 w-4" /> 选择
                </button>
              )}
            </div>
          )}
          <div className="flex-1" />
          <span className="hidden text-xs text-mute lg:inline">{latestN ? `v${viewing?.n ?? latestN}` : ''}</span>
          <button onClick={() => copyLink(`/share/${id}`, '分享')} disabled={!hasFiles}
            className="h-9 rounded-full px-4 text-sm ring-1 ring-line hover:bg-white disabled:opacity-40">分享</button>
          {canEdit ? (
            <button disabled={!hasFiles} onClick={() => { copyLink(`/p/${id}`, '发布'); window.open(`/p/${id}`, '_blank'); }}
              className="h-9 rounded-full bg-[#4f6bff] px-4 text-sm text-white hover:bg-[#3f5bef] disabled:opacity-40">发布</button>
          ) : (
            <button onClick={remix} className="h-9 rounded-full bg-[#4f6bff] px-4 text-sm text-white hover:bg-[#3f5bef]">Remix</button>
          )}
        </header>

        <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-white ring-1 ring-line">
          {viewing && (
            <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-3 bg-amber-50 px-4 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
              <History className="h-4 w-4" /> 正在查看历史版本 v{viewing.n}
              <div className="flex-1" />
              {canEdit && <button onClick={() => restore(viewing.n)} className="rounded-full bg-amber-600 px-3 py-1 text-xs text-white">恢复此版本</button>}
              <button onClick={() => setViewing(null)} className="rounded-full px-3 py-1 text-xs ring-1 ring-amber-300">返回最新</button>
            </div>
          )}

          <div className={`h-full ${tab === 'preview' ? '' : 'hidden'} ${viewing ? 'pt-10' : ''}`}>
            {hasFiles ? (
              <div className={`flex h-full justify-center ${device === 'mobile' ? 'bg-[#f0f0ef] py-6' : ''}`}>
                <SandboxFrame files={previewFiles} storageKey={id} inspect={picking} reloadKey={reloadKey}
                  onError={setSbxError}
                  onSelect={(el) => { setSelection(el); setPicking(false); setMobilePane('chat'); toast(`已选中 <${el.tag}>，描述你想怎么改`); }}
                  className={device === 'mobile' ? 'h-full w-[390px] rounded-[28px] shadow-xl ring-8 ring-zinc-900' : 'h-full w-full'} />
              </div>
            ) : (
              <EmptyPreview running={running} />
            )}
            {picking && (
              <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-blue-600 px-4 py-1.5 text-xs text-white shadow-lg">
                点击预览中的任意元素进行选择 · Esc 取消
              </div>
            )}
            {sbxError && !running && (
              <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-rose-200">
                <div className="mb-1 flex items-center gap-2 text-sm font-medium text-rose-600">
                  <Wrench className="h-4 w-4" /> 预览{sbxError.kind === 'compile' ? '编译' : '运行'}出错{sbxError.file ? ` · ${sbxError.file}` : ''}
                  <div className="flex-1" />
                  <button onClick={() => setSbxError(null)} className="text-zinc-400 hover:text-ink"><X className="h-4 w-4" /></button>
                </div>
                <pre className="scroll-thin mb-3 max-h-28 overflow-auto font-mono text-xs whitespace-pre-wrap text-zinc-700">{sbxError.message}</pre>
                {canEdit && (
                  <button onClick={fixError} className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm text-white">
                    <Sparkles className="h-4 w-4" /> 让 Alex 修复
                  </button>
                )}
              </div>
            )}
          </div>
          <div className={`h-full ${tab === 'code' ? '' : 'hidden'} ${viewing ? 'pt-10' : ''}`}>
            <CodeView files={codeFiles} streamingPath={streamingPath} readOnly={!canEdit || !!viewing || running}
              onSave={saveManual} projectTitle={project?.title ?? 'project'} />
          </div>
        </div>
      </section>
      <EscToCancel active={picking} onCancel={() => setPicking(false)} />
    </div>
  );
}

function EscToCancel({ active, onCancel }: { active: boolean; onCancel: () => void }) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active]);
  return null;
}

function EmptyPreview({ running }: { running: boolean }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-[radial-gradient(ellipse_at_top,#eef2ff,transparent_60%)]">
      <div className="relative">
        <LogoMark className={`h-14 w-14 text-zinc-800 ${running ? 'animate-pulse' : ''}`} />
      </div>
      <div className="text-center">
        <div className="text-[15px] font-medium">{running ? '智能体团队正在构建你的应用…' : '应用预览会显示在这里'}</div>
        <div className="mt-1 text-sm text-mute">{running ? '代码写好后会自动在这里运行' : '在左侧描述需求，生成后可实时交互'}</div>
      </div>
    </div>
  );
}
