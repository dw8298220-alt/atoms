import { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, ShieldCheck, X } from 'lucide-react';
import { PRESETS, getSettings, llmHeaders, onOpenSettings, saveSettings, type LlmSettings } from '../lib/settings';
import { api } from '../lib/api';
import { toast } from './Toaster';

// Keys with a recognizable prefix switch to the matching provider, so an
// OpenRouter/Anthropic key is never sent to the default DeepSeek endpoint.
function detectPreset(key: string, currentPreset: string): Partial<LlmSettings> {
  const k = key.trim();
  const id = k.startsWith('sk-or-') ? 'openrouter' : k.startsWith('sk-ant-') ? 'anthropic' : null;
  if (!id || id === currentPreset) return {};
  const p = PRESETS.find((x) => x.id === id)!;
  return { presetId: p.id, provider: p.provider, baseUrl: p.baseUrl, model: p.model };
}

export default function SettingsModal() {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | undefined>();
  const [draft, setDraft] = useState<LlmSettings>(getSettings());
  const [show, setShow] = useState(false);
  const [test, setTest] = useState<{ state: 'idle' | 'loading' | 'ok' | 'err'; text?: string }>({ state: 'idle' });

  useEffect(
    () =>
      onOpenSettings((r) => {
        setDraft(getSettings());
        setReason(r);
        setTest({ state: 'idle' });
        setOpen(true);
      }),
    [],
  );
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const set = (p: Partial<LlmSettings>) => {
    setDraft((d) => ({ ...d, ...p }));
    setTest({ state: 'idle' });
  };

  async function runTest() {
    setTest({ state: 'loading' });
    try {
      const r = await api.testLlm(llmHeaders(draft));
      setTest({ state: 'ok', text: `连接成功 · ${r.latencyMs}ms${r.sample ? ` · 回复「${r.sample.slice(0, 20)}」` : ''}` });
    } catch (e: any) {
      setTest({ state: 'err', text: e.message });
    }
  }

  function save() {
    saveSettings({ ...draft, apiKey: draft.apiKey.trim(), baseUrl: draft.baseUrl.trim().replace(/\/+$/, ''), model: draft.model.trim() });
    setOpen(false);
    toast('模型设置已保存');
  }

  const input = 'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none transition focus:border-zinc-400';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4 backdrop-blur-[2px]" onMouseDown={() => setOpen(false)}>
      <div className="fade-up w-full max-w-[520px] rounded-3xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-semibold">模型设置</h2>
          <button onClick={() => setOpen(false)} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="mb-5 text-sm text-mute">{reason || '自带 API Key（BYOK）。智能体团队将使用你配置的模型来规划和编写代码。'}</p>

        <div className="mb-4 grid grid-cols-3 gap-2">
          {PRESETS.map((p) => (
            <button key={p.id}
              onClick={() => set({ presetId: p.id, provider: p.provider, baseUrl: p.baseUrl || draft.baseUrl, model: p.model || draft.model })}
              className={`rounded-xl border px-2 py-2 text-left text-xs transition ${draft.presetId === p.id ? 'border-ink bg-zinc-50' : 'border-line hover:border-zinc-300'}`}>
              <div className="font-medium text-[13px]">{p.name}</div>
              <div className="truncate text-mute">{p.hint}</div>
            </button>
          ))}
        </div>

        <label className="mb-1.5 block text-xs font-medium text-zinc-600">API Key</label>
        <div className="relative mb-3">
          <input className={input + ' pr-10 font-mono'} type={show ? 'text' : 'password'} value={draft.apiKey} autoFocus
            placeholder="sk-..." onChange={(e) => set({ apiKey: e.target.value, ...detectPreset(e.target.value, draft.presetId) })} autoComplete="off" spellCheck={false} />
          <button onClick={() => setShow(!show)} className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <div className="mb-3 grid grid-cols-[1fr_auto] gap-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-600">Base URL</label>
            <input className={input + ' font-mono text-xs'} value={draft.baseUrl} placeholder="https://.../v1" onChange={(e) => set({ baseUrl: e.target.value })} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-600">协议</label>
            <select className={input + ' text-xs'} value={draft.provider} onChange={(e) => set({ provider: e.target.value as LlmSettings['provider'] })}>
              <option value="openai">OpenAI 兼容</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
        </div>
        <label className="mb-1.5 block text-xs font-medium text-zinc-600">模型</label>
        <input className={input + ' mb-4 font-mono text-xs'} value={draft.model} placeholder="model name" onChange={(e) => set({ model: e.target.value })} />

        <div className="mb-5 flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs leading-relaxed text-emerald-800">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          Key 只保存在当前浏览器的 localStorage，仅在请求时经服务端透传给模型服务商（解决跨域），服务端不落库、不记录日志。
        </div>

        {test.state !== 'idle' && (
          <div className={`mb-4 rounded-xl px-3 py-2 text-xs ${test.state === 'ok' ? 'bg-emerald-50 text-emerald-700' : test.state === 'err' ? 'bg-rose-50 text-rose-700' : 'bg-zinc-50 text-zinc-600'}`}>
            {test.state === 'loading' ? '正在测试连接…' : test.text}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={runTest} disabled={!draft.apiKey || test.state === 'loading'}
            className="flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm hover:bg-zinc-50 disabled:opacity-50">
            {test.state === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : test.state === 'ok' ? <Check className="h-4 w-4 text-emerald-600" /> : null}
            测试连接
          </button>
          <button onClick={save} disabled={!draft.apiKey || !draft.baseUrl || !draft.model}
            className="rounded-full bg-ink px-5 py-2 text-sm text-white hover:bg-black disabled:opacity-40">保存</button>
        </div>
      </div>
    </div>
  );
}
