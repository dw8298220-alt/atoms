import type {
  BuildMode,
  FileMap,
  ProjectDetail,
  ProjectSummary,
  SelectedElement,
  StreamEvent,
  VersionInfo,
} from '../shared/protocol';
import { llmHeaders, workspaceId } from './settings';

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId(), ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`);
  return data as T;
}

// Tiny cross-component refresh signal for the sidebar "最近" list.
const listeners = new Set<() => void>();
export const onProjectsChanged = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const projectsChanged = () => listeners.forEach((l) => l());

export const api = {
  listProjects: () => req<ProjectSummary[]>('/api/projects'),
  listTemplates: () => req<ProjectSummary[]>('/api/templates'),
  getProject: (id: string) => req<ProjectDetail>(`/api/projects/${id}`),
  getFiles: (id: string) => req<{ files: FileMap }>(`/api/projects/${id}/files`),
  getVersion: (id: string, n: number) => req<{ files: FileMap }>(`/api/projects/${id}/versions/${n}`),
  createProject: (prompt: string, mode: BuildMode) =>
    req<{ id: string }>('/api/projects', { method: 'POST', body: JSON.stringify({ prompt, mode }) }),
  rename: (id: string, title: string) => req(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  remove: (id: string) => req(`/api/projects/${id}`, { method: 'DELETE' }),
  remix: (id: string) => req<{ id: string }>(`/api/projects/${id}/remix`, { method: 'POST' }),
  saveFiles: (id: string, files: FileMap, summary: string) =>
    req<{ version: VersionInfo }>(`/api/projects/${id}/files`, { method: 'PUT', body: JSON.stringify({ files, summary }) }),
  restore: (id: string, n: number) =>
    req<{ version: VersionInfo; files: FileMap }>(`/api/projects/${id}/restore`, { method: 'POST', body: JSON.stringify({ n }) }),
  testLlm: (headers: Record<string, string>) =>
    req<{ ok: boolean; latencyMs: number; sample: string }>('/api/llm/test', { method: 'POST', headers }),
};

export async function streamChat(
  projectId: string,
  body: { prompt: string; mode: BuildMode; selection?: SelectedElement | null },
  onEvent: (ev: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api/projects/${projectId}/chat`, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-workspace-id': workspaceId(), ...llmHeaders() },
    body: JSON.stringify(body),
  });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      for (const line of chunk.split('\n')) {
        if (line.startsWith('data: ')) onEvent(JSON.parse(line.slice(6)) as StreamEvent);
      }
    }
  }
}
