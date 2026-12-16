import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, ChevronDown, FileText, MousePointerClick, Paperclip, Plus, Square, X } from 'lucide-react';
import type { BuildMode, SelectedElement } from '../shared/protocol';
import { toast } from './Toaster';

const MODES: { id: BuildMode; name: string; desc: string; badge?: string }[] = [
  { id: 'build', name: '构建', desc: '通用构建模式 · Alex 直接编码' },
  { id: 'plan', name: '计划', desc: 'Mike 规划并分配：Emma → Bob → Alex', badge: '团队' },
];

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (attachments: string) => void;
  mode: BuildMode;
  onModeChange: (m: BuildMode) => void;
  placeholder?: string;
  running?: boolean;
  onStop?: () => void;
  selection?: SelectedElement | null;
  onClearSelection?: () => void;
  onPickElement?: () => void;
  picking?: boolean;
  big?: boolean;
  autoFocus?: boolean;
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
    </svg>
  );
}

export default function Composer(p: Props) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [modeOpen, setModeOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [listening, setListening] = useState(false);
  const recRef = useRef<any>(null);

  useEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, p.big ? 260 : 200) + 'px';
  }, [p.value, p.big]);

  const canSend = !!p.value.trim() && !p.running;
  function submit() {
    if (!canSend) return;
    const att = files.map((f) => `\n\n[附件 ${f.name}]\n${f.text.slice(0, 12000)}`).join('');
    p.onSubmit(att);
    setFiles([]);
  }

  function toggleVoice() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return toast('当前浏览器不支持语音输入，请使用 Chrome', 'err');
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new SR();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.continuous = true;
    const base = p.value;
    rec.onresult = (e: any) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      p.onChange(base + text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
    recRef.current = rec;
    setListening(true);
  }

  async function onFiles(list: FileList | null) {
    if (!list) return;
    for (const f of Array.from(list)) {
      if (f.size > 200_000) {
        toast(`${f.name} 超过 200KB`, 'err');
        continue;
      }
      setFiles((x) => [...x, { name: f.name, text: '' }]);
      const text = await f.text();
      setFiles((x) => x.map((i) => (i.name === f.name ? { ...i, text } : i)));
    }
  }

  const mode = MODES.find((m) => m.id === p.mode)!;

  return (
    <div className={`relative rounded-[26px] bg-white ring-1 ring-line transition focus-within:ring-zinc-300 ${p.big ? 'shadow-[0_8px_30px_-12px_rgba(0,0,0,.12)]' : 'shadow-sm'}`}>
      {(p.selection || files.length > 0) && (
        <div className="flex flex-wrap gap-2 px-4 pt-3">
          {p.selection && (
            <span className="flex max-w-full items-center gap-1.5 rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-700">
              <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">已选中 &lt;{p.selection.tag}&gt; {p.selection.text.slice(0, 24)}</span>
              <button onClick={p.onClearSelection} className="hover:text-blue-900"><X className="h-3 w-3" /></button>
            </span>
          )}
          {files.map((f) => (
            <span key={f.name} className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2 py-1 text-xs">
              <FileText className="h-3.5 w-3.5" /> {f.name}
              <button onClick={() => setFiles((x) => x.filter((i) => i.name !== f.name))}><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={ta}
        autoFocus={p.autoFocus}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={p.placeholder}
        rows={p.big ? 3 : 2}
        className={`scroll-thin block w-full resize-none bg-transparent px-5 pt-4 outline-none placeholder:text-zinc-400 ${p.big ? 'text-[17px]' : 'text-[15px]'}`}
      />
      <div className="flex items-center gap-2 px-3 pt-1 pb-3">
        <div className="relative">
          <button onClick={() => setPlusOpen(!plusOpen)} className="flex h-9 w-9 items-center justify-center rounded-full ring-1 ring-line hover:bg-zinc-50" title="更多">
            <Plus className="h-[18px] w-[18px]" />
          </button>
          {plusOpen && (
            <div className="absolute bottom-11 left-0 z-30 w-52 rounded-2xl bg-white p-1.5 text-sm shadow-xl ring-1 ring-black/5" onMouseLeave={() => setPlusOpen(false)}>
              <button onClick={() => { fileRef.current?.click(); setPlusOpen(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 hover:bg-zinc-100">
                <Paperclip className="h-4 w-4" /> 上传文本文件
              </button>
              {p.onPickElement && (
                <button onClick={() => { p.onPickElement!(); setPlusOpen(false); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 hover:bg-zinc-100">
                  <MousePointerClick className="h-4 w-4" /> 在预览中选择元素
                </button>
              )}
            </div>
          )}
          <input ref={fileRef} type="file" multiple hidden accept=".txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.css,.html" onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
        </div>
        {p.onPickElement && (
          <button onClick={p.onPickElement} title="Visual Edit：在预览中点选元素"
            className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm ring-1 transition ${p.picking ? 'bg-blue-50 text-blue-700 ring-blue-200' : 'ring-line hover:bg-zinc-50'}`}>
            <MousePointerClick className="h-4 w-4" /> <span className="hidden sm:inline">选择</span>
          </button>
        )}
        <div className="flex-1" />
        <div className="relative">
          <button onClick={() => setModeOpen(!modeOpen)} className="flex h-9 items-center gap-1 rounded-full px-3.5 text-[15px] ring-1 ring-line hover:bg-zinc-50" aria-label="选择构建模式">
            {mode.name} <ChevronDown className="h-4 w-4 text-zinc-500" />
          </button>
          {modeOpen && (
            <div className={`absolute right-0 z-30 w-72 rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-black/5 ${p.big ? 'top-11' : 'bottom-11'}`} onMouseLeave={() => setModeOpen(false)}>
              {MODES.map((m) => (
                <button key={m.id} onClick={() => { p.onModeChange(m.id); setModeOpen(false); }}
                  className="flex w-full items-center rounded-xl px-3.5 py-3 text-left hover:bg-zinc-50">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 text-[15px] font-medium">
                      {m.name}
                      {m.badge && <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-600">{m.badge}</span>}
                    </div>
                    <div className="mt-0.5 text-xs text-mute">{m.desc}</div>
                  </div>
                  {p.mode === m.id && <Check className="h-4 w-4" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <button onClick={toggleVoice} title="语音输入"
          className={`flex h-9 w-9 items-center justify-center rounded-full ring-1 transition ${listening ? 'bg-rose-50 text-rose-600 ring-rose-200 animate-pulse' : 'ring-line hover:bg-zinc-50'}`}>
          <MicIcon />
        </button>
        {p.running ? (
          <button onClick={p.onStop} className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-white" title="停止">
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button onClick={submit} disabled={!canSend} className="flex h-9 w-9 items-center justify-center rounded-full bg-ink text-white transition disabled:bg-zinc-300" title="发送">
            <ArrowUp className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>
    </div>
  );
}
