import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Brain, Check, CheckCircle2, ChevronDown, Copy, FilePen, FileX, History, Loader2, MousePointerClick, RotateCcw } from 'lucide-react';
import AgentAvatar from './AgentAvatar';
import Markdown from './Markdown';
import { AGENTS, parseAgentOutput, type AgentId, type ChatMessage } from '../shared/protocol';

export interface LiveAgent {
  id: string;
  agent: AgentId;
  text: string;
  /** Model reasoning streamed so far (thinking models only). */
  thinking?: string;
}

/** Collapsible model reasoning: open and auto-scrolling while the model thinks, folded afterwards. */
function ThinkingBlock({ text, active }: { text: string; active: boolean }) {
  const [open, setOpen] = useState<boolean | null>(null);
  const shown = open ?? active;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown && active && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, shown, active]);
  return (
    <div className="mb-2">
      <button onClick={() => setOpen(!shown)} className="flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-ink">
        {active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
        <span className={active ? 'shimmer-text' : ''}>{active ? '思考中' : '思考过程'} · {text.length.toLocaleString()} 字</span>
        <ChevronDown className={`h-3.5 w-3.5 transition ${shown ? 'rotate-180' : ''}`} />
      </button>
      {shown && (
        <div ref={box} className="scroll-thin mt-1.5 max-h-56 overflow-y-auto border-l-2 border-zinc-200 pl-3 text-[13px] leading-relaxed whitespace-pre-wrap text-zinc-500">
          {text}
        </div>
      )}
    </div>
  );
}

function AgentHeader({ agent }: { agent: AgentId }) {
  return (
    <div className="mb-2 flex items-center gap-2.5">
      <AgentAvatar agent={agent} size={30} />
      <span className="text-[15px] text-zinc-600">{AGENTS[agent].name}</span>
      <span className="h-3 w-px bg-zinc-300" />
      <span className="text-[15px] text-zinc-500">{AGENTS[agent].role}</span>
    </div>
  );
}

function Steps({ steps, streaming }: { steps: ReturnType<typeof parseAgentOutput>['steps']; streaming: boolean }) {
  const [open, setOpen] = useState(false);
  const doneCount = steps.filter((s) => s.done).length;
  const active = streaming && steps.some((s) => !s.done);
  return (
    <div className="mb-2">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 py-1 text-[15px] text-zinc-500 hover:text-ink">
        {active ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <CheckCircle2 className="h-[18px] w-[18px]" strokeWidth={1.6} />}
        <span className={active ? 'shimmer-text' : ''}>{active ? `正在处理第 ${steps.length} 步` : `已处理${doneCount}步`}</span>
        <ChevronDown className={`h-4 w-4 transition ${open || active ? 'rotate-180' : ''}`} />
      </button>
      {(open || active) && (
        <div className="mt-1 ml-2 space-y-1 border-l border-zinc-200 pl-4">
          {steps.map((s, i) => (
            <div key={i} className="fade-up flex items-center gap-2 text-[13px] text-zinc-600">
              {s.kind === 'delete' ? <FileX className="h-3.5 w-3.5" /> : s.done ? <FilePen className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{s.kind === 'delete' ? '删除' : s.done ? '写入' : '正在写入'}</span>
              <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[12px]">{s.path}</code>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  message?: ChatMessage;
  live?: LiveAgent;
  isLatestVersion?: boolean;
  onViewVersion?: (n: number) => void;
  onRestore?: (n: number) => void;
  onRetry?: () => void;
  readOnly?: boolean;
}

export default function MessageItem({ message, live, onViewVersion, onRestore, onRetry, isLatestVersion, readOnly }: Props) {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);

  if (message?.role === 'user') {
    const [main, ...att] = message.content.split('\n\n[附件 ');
    return (
      <div className="fade-up flex flex-col items-end gap-1.5">
        {message.meta.selection && (
          <span className="flex max-w-[85%] items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-700">
            <MousePointerClick className="h-3 w-3" /> &lt;{message.meta.selection.tag}&gt; {message.meta.selection.text.slice(0, 30)}
          </span>
        )}
        <div className="max-w-[85%] rounded-2xl bg-[#e9e9e8] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap">
          {main.length > 600 && !expanded ? (
            <>
              {main.slice(0, 600)}…<button onClick={() => setExpanded(true)} className="ml-1 text-blue-600">展开</button>
            </>
          ) : (
            main
          )}
          {att.length > 0 && <div className="mt-1 text-xs text-zinc-500">📎 {att.length} 个附件</div>}
        </div>
      </div>
    );
  }

  const agent = (message?.agent ?? live?.agent)!;
  const text = message?.content ?? live?.text ?? '';
  const streaming = !!live;
  const thinking = message?.meta.thinking ?? live?.thinking ?? '';
  const reasoningNow = streaming && !!thinking && !text;
  const thinkLabel = '思考中…';
  const meta = message?.meta ?? {};

  if (agent === 'emma' || agent === 'bob') {
    return (
      <div className="fade-up">
        <AgentHeader agent={agent} />
        <div className="ml-10 rounded-2xl bg-white px-4 py-3 text-[14px] leading-relaxed ring-1 ring-line">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-zinc-500">
            {streaming ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3 text-emerald-600" />}
            {agent === 'emma' ? '产品方案' : '架构设计'}
          </div>
          {thinking && <ThinkingBlock text={thinking} active={reasoningNow} />}
          {text ? <Markdown text={text} className={streaming ? 'caret' : ''} /> : !thinking && <span className="shimmer-text text-sm">{thinkLabel}</span>}
          {meta.error && <ErrorBox text={meta.error} onRetry={onRetry} />}
        </div>
      </div>
    );
  }

  const parsed = parseAgentOutput(text);
  const prose = parsed.prose;
  return (
    <div className="fade-up group">
      <AgentHeader agent={agent} />
      <div className="ml-10">
        {thinking && <ThinkingBlock text={thinking} active={reasoningNow} />}
        {parsed.steps.length > 0 && <Steps steps={parsed.steps} streaming={streaming} />}
        {prose.length === 0 && streaming && parsed.steps.length === 0 && !thinking && <div className="shimmer-text py-1 text-[15px]">{thinkLabel}</div>}
        {prose.map((p, i) => (
          <Markdown key={i} text={p} className={`text-[15px] leading-[1.75] ${streaming && i === prose.length - 1 && !parsed.steps.some((s) => !s.done) ? 'caret' : ''}`} />
        ))}
        {meta.version !== undefined && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-line">
            <History className="h-4 w-4 text-zinc-500" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">版本 v{meta.version}{isLatestVersion && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">当前</span>}</div>
              <div className="text-xs text-mute">{parsed.files.length} 个文件改动</div>
            </div>
            <button onClick={() => onViewVersion?.(meta.version!)} className="rounded-full px-3 py-1 text-xs ring-1 ring-line hover:bg-zinc-50">查看</button>
            {!isLatestVersion && !readOnly && (
              <button onClick={() => onRestore?.(meta.version!)} className="flex items-center gap-1 rounded-full px-3 py-1 text-xs ring-1 ring-line hover:bg-zinc-50">
                <RotateCcw className="h-3 w-3" />恢复
              </button>
            )}
          </div>
        )}
        {meta.stopped && <div className="mt-2 text-xs text-zinc-500">⏹ 已停止生成</div>}
        {meta.error && <ErrorBox text={meta.error} onRetry={readOnly ? undefined : onRetry} />}
        {!streaming && (
          <div className="mt-2 flex gap-1 opacity-60 transition group-hover:opacity-100">
            <button title="复制"
              onClick={() => {
                navigator.clipboard.writeText(prose.join('\n\n'));
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-black/5">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="mt-2 flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1 break-words">{text}</div>
      {onRetry && <button onClick={onRetry} className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs ring-1 ring-rose-200 hover:bg-rose-100">重试</button>}
    </div>
  );
}
