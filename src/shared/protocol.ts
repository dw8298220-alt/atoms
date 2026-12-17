// Shared types + the streaming tag protocol parser.
// Agents emit plain text with a few XML-ish tags. Any OpenAI-compatible or
// Anthropic model can follow this reliably (no vendor tool-calling needed),
// and the parser tolerates unclosed tags so it can run on partial streams.

export type FileMap = Record<string, string>;
export type AgentId = 'mike' | 'emma' | 'bob' | 'alex';
export type BuildMode = 'build' | 'plan';

export interface ProjectSummary {
  id: string;
  title: string;
  mode: BuildMode;
  currentVersion: number;
  createdAt: number;
  updatedAt: number;
  isTemplate?: boolean;
  description?: string;
  forkedFrom?: string | null;
  /** True when the project belongs to the requesting workspace. */
  mine?: boolean;
}

export interface VersionInfo {
  n: number;
  summary: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  role: 'user' | 'agent';
  agent?: AgentId;
  content: string; // raw text (agent output, or user prompt)
  meta: {
    version?: number;
    selection?: SelectedElement | null;
    error?: string;
    stopped?: boolean;
    /** The model's reasoning for this reply (thinking models only, capped). */
    thinking?: string;
  };
  createdAt: number;
}

export interface ProjectDetail extends ProjectSummary {
  files: FileMap;
  versions: VersionInfo[];
  messages: ChatMessage[];
  canEdit: boolean;
}

export interface SelectedElement {
  tag: string;
  text: string;
  className: string;
  selector: string;
  html: string;
}

export type StreamEvent =
  | { type: 'user'; message: ChatMessage }
  | { type: 'agent_start'; agent: AgentId; id: string }
  | { type: 'delta'; agent: AgentId; id: string; text: string }
  /** A chunk of a thinking model's reasoning. */
  | { type: 'thinking'; agent: AgentId; id: string; text: string }
  | { type: 'agent_end'; agent: AgentId; message: ChatMessage }
  | { type: 'version'; version: VersionInfo; files: FileMap }
  | { type: 'title'; title: string }
  | { type: 'error'; message: string }
  | { type: 'done' };

export interface ParsedFile {
  path: string;
  content: string;
  done: boolean;
}

export interface ParsedOutput {
  /** Prose outside of tags, in order, as separate paragraphs. */
  prose: string[];
  files: ParsedFile[];
  deletes: string[];
  suggestions: string[];
  /** Ordered steps for the "已处理 N 步" timeline. */
  steps: { kind: 'write' | 'delete'; path: string; done: boolean }[];
}

const OPEN_FILE = /<file\s+path\s*=\s*["']([^"']+)["']\s*>/g;

function stripFences(code: string): string {
  let c = code.replace(/^\s*\n/, '');
  // Models sometimes wrap the file body in ``` fences despite instructions.
  c = c.replace(/^\s*```[a-zA-Z0-9]*\s*\n/, '');
  c = c.replace(/\n?\s*```\s*$/, '');
  return c.replace(/\s+$/, '') + '\n';
}

function normalizePath(p: string): string {
  let path = p.trim().replace(/^\.?\/+/, '');
  if (!path.startsWith('src/') && !path.includes('/')) path = 'src/' + path;
  return path;
}

export function parseAgentOutput(raw: string): ParsedOutput {
  const out: ParsedOutput = { prose: [], files: [], deletes: [], suggestions: [], steps: [] };
  let rest = raw;

  // suggestions block (may be partial at the end)
  const sugIdx = rest.indexOf('<suggestions>');
  if (sugIdx >= 0) {
    const endIdx = rest.indexOf('</suggestions>', sugIdx);
    const body = rest.slice(sugIdx + 13, endIdx >= 0 ? endIdx : undefined);
    if (endIdx >= 0) {
      out.suggestions = body
        .split('\n')
        .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 4);
    }
    rest = rest.slice(0, sugIdx) + (endIdx >= 0 ? rest.slice(endIdx + 14) : '');
  }

  let cursor = 0;
  const pushProse = (s: string) => {
    const cleaned = s
      .replace(/<delete\s+path\s*=\s*["']([^"']+)["']\s*\/?>(?:<\/delete>)?/g, (_m, p: string) => {
        const path = normalizePath(p);
        out.deletes.push(path);
        out.steps.push({ kind: 'delete', path, done: true });
        return '';
      })
      // hide a half-typed tag at the very end of the stream
      .replace(/<[a-z/][^>]*$/i, '')
      .trim();
    if (cleaned) out.prose.push(cleaned);
  };

  OPEN_FILE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = OPEN_FILE.exec(rest))) {
    pushProse(rest.slice(cursor, m.index));
    const path = normalizePath(m[1]);
    const bodyStart = m.index + m[0].length;
    const close = rest.indexOf('</file>', bodyStart);
    const done = close >= 0;
    const content = stripFences(rest.slice(bodyStart, done ? close : undefined).replace(/<\/fil?e?$|<\/f?$|<\/?$/, ''));
    out.files.push({ path, content, done });
    out.steps.push({ kind: 'write', path, done });
    if (!done) {
      cursor = rest.length;
      break;
    }
    cursor = close + 7;
    OPEN_FILE.lastIndex = cursor;
  }
  if (cursor < rest.length) pushProse(rest.slice(cursor));
  return out;
}

/** Apply the parsed (complete) output onto a file map. */
export function applyOutput(files: FileMap, parsed: ParsedOutput): { files: FileMap; changed: boolean } {
  const next: FileMap = { ...files };
  let changed = false;
  for (const f of parsed.files) {
    if (!f.done) continue;
    if (next[f.path] !== f.content) {
      next[f.path] = f.content;
      changed = true;
    }
  }
  for (const d of parsed.deletes) {
    if (d in next) {
      delete next[d];
      changed = true;
    }
  }
  return { files: next, changed };
}

export const AGENTS: Record<AgentId, { name: string; role: string; color: string; emoji: string }> = {
  mike: { name: 'Mike', role: '团队负责人', color: '#f59e0b', emoji: '🧭' },
  emma: { name: 'Emma', role: '产品经理', color: '#ec4899', emoji: '📝' },
  bob: { name: 'Bob', role: '架构师', color: '#10b981', emoji: '🏗️' },
  alex: { name: 'Alex', role: '工程师', color: '#3b82f6', emoji: '💻' },
};
