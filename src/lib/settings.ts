import { useSyncExternalStore } from 'react';

export interface LlmSettings {
  provider: 'openai' | 'anthropic';
  baseUrl: string;
  apiKey: string;
  model: string;
  presetId: string;
}

export const PRESETS: { id: string; name: string; provider: LlmSettings['provider']; baseUrl: string; model: string; hint: string }[] = [
  { id: 'deepseek', name: 'DeepSeek', provider: 'openai', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', hint: 'platform.deepseek.com' },
  { id: 'openai', name: 'OpenAI', provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1', hint: 'platform.openai.com' },
  { id: 'anthropic', name: 'Anthropic', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5', hint: 'console.anthropic.com' },
  { id: 'openrouter', name: 'OpenRouter', provider: 'openai', baseUrl: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-sonnet-4.5', hint: 'openrouter.ai' },
  { id: 'siliconflow', name: '硅基流动', provider: 'openai', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen3-Coder-480B-A35B-Instruct', hint: 'cloud.siliconflow.cn' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', provider: 'openai', baseUrl: '', model: '', hint: 'OneAPI / 中转 / 本地模型' },
];

const KEY = 'atoms-demo:llm';
const DEFAULT: LlmSettings = { ...PRESETS[0], presetId: PRESETS[0].id, apiKey: '' };

let current: LlmSettings = (() => {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return DEFAULT;
  }
})();
const listeners = new Set<() => void>();

// Keep every open tab in sync when settings change (or are cleared) elsewhere.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY && e.key !== null) return;
  try {
    current = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    current = DEFAULT;
  }
  listeners.forEach((l) => l());
});

export function getSettings() {
  return current;
}
export function saveSettings(s: LlmSettings) {
  current = s;
  localStorage.setItem(KEY, JSON.stringify(s));
  listeners.forEach((l) => l());
}
export function useSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
export const hasKey = (s = current) => !!s.apiKey && !!s.baseUrl && !!s.model;

export function llmHeaders(s = current): Record<string, string> {
  return {
    'x-llm-key': s.apiKey,
    'x-llm-base-url': s.baseUrl,
    'x-llm-model': s.model,
    'x-llm-provider': s.provider,
  };
}

// Anonymous workspace identity (no sign-up): a random id kept in this browser.
// Clearing site data loses it, so it can be exported as a recovery link
// (/?ws=<id>) and restored on any browser.
export const isValidWorkspaceId = (id: string) => /^[A-Za-z0-9_-]{8,64}$/.test(id);

export function setWorkspaceId(id: string) {
  localStorage.setItem('atoms-demo:ws', id);
}

/** Accepts a raw id or a full recovery link. Returns the id or null. */
export function parseWorkspaceInput(input: string): string | null {
  const s = input.trim();
  let id = s;
  try {
    id = new URL(s).searchParams.get('ws') ?? s;
  } catch {}
  return isValidWorkspaceId(id) ? id : null;
}

/** Apply ?ws=<id> from the URL (recovery link), then strip it from the address bar. */
export function applyWorkspaceFromUrl() {
  const url = new URL(location.href);
  const ws = url.searchParams.get('ws');
  if (ws === null) return false;
  if (isValidWorkspaceId(ws)) setWorkspaceId(ws);
  url.searchParams.delete('ws');
  history.replaceState(null, '', url.pathname + url.search + url.hash);
  return isValidWorkspaceId(ws);
}

export function workspaceId(): string {
  let id = localStorage.getItem('atoms-demo:ws');
  if (!id) {
    id = crypto.randomUUID().replace(/-/g, '');
    localStorage.setItem('atoms-demo:ws', id);
  }
  return id;
}

// Global "open settings" signal so any component can pop the BYOK dialog.
const openListeners = new Set<(reason?: string) => void>();
export function openSettings(reason?: string) {
  openListeners.forEach((l) => l(reason));
}
export function onOpenSettings(l: (reason?: string) => void) {
  openListeners.add(l);
  return () => {
    openListeners.delete(l);
  };
}
