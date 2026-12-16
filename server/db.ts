import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import type {
  BuildMode,
  ChatMessage,
  FileMap,
  ProjectDetail,
  ProjectSummary,
  VersionInfo,
} from '../src/shared/protocol.ts';

const DB_PATH = resolve(process.env.DB_PATH || 'data/atoms-demo.db');
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT 'build',
    current_version INTEGER NOT NULL DEFAULT 0,
    is_template INTEGER NOT NULL DEFAULT 0,
    forked_from TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_projects_ws ON projects(workspace_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS versions (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    n INTEGER NOT NULL,
    summary TEXT NOT NULL,
    files_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (project_id, n)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    agent TEXT,
    content TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, created_at);
`);

export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');

type Row = Record<string, any>;

function toSummary(r: Row): ProjectSummary {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    mode: r.mode as BuildMode,
    currentVersion: r.current_version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    isTemplate: !!r.is_template,
    forkedFrom: r.forked_from,
  };
}

export function listProjects(workspaceId: string): ProjectSummary[] {
  const rows = db
    .prepare('SELECT * FROM projects WHERE workspace_id = ? AND is_template = 0 ORDER BY updated_at DESC LIMIT 200')
    .all(workspaceId) as Row[];
  return rows.map(toSummary);
}

export function listTemplates(): ProjectSummary[] {
  const rows = db.prepare('SELECT * FROM projects WHERE is_template = 1 ORDER BY created_at ASC').all() as Row[];
  return rows.map(toSummary);
}

export function getProjectRow(id: string): Row | undefined {
  return db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
}

export function getFiles(projectId: string, n?: number): FileMap {
  const row = (
    n === undefined
      ? db.prepare('SELECT files_json FROM versions WHERE project_id = ? ORDER BY n DESC LIMIT 1').get(projectId)
      : db.prepare('SELECT files_json FROM versions WHERE project_id = ? AND n = ?').get(projectId, n)
  ) as Row | undefined;
  return row ? JSON.parse(row.files_json) : {};
}

export function getVersions(projectId: string): VersionInfo[] {
  const rows = db
    .prepare('SELECT n, summary, created_at FROM versions WHERE project_id = ? ORDER BY n ASC')
    .all(projectId) as Row[];
  return rows.map((r) => ({ n: r.n, summary: r.summary, createdAt: r.created_at }));
}

function toMessage(r: Row): ChatMessage {
  return {
    id: r.id,
    projectId: r.project_id,
    role: r.role,
    agent: r.agent ?? undefined,
    content: r.content,
    meta: JSON.parse(r.meta_json || '{}'),
    createdAt: r.created_at,
  };
}

export function getMessages(projectId: string): ChatMessage[] {
  return (db.prepare('SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, rowid ASC').all(projectId) as Row[]).map(
    toMessage,
  );
}

export function getProjectDetail(id: string, workspaceId: string): ProjectDetail | null {
  const r = getProjectRow(id);
  if (!r) return null;
  return {
    ...toSummary(r),
    files: getFiles(id),
    versions: getVersions(id),
    messages: getMessages(id),
    canEdit: r.workspace_id === workspaceId && !r.is_template,
  };
}

export function createProject(opts: {
  workspaceId: string;
  title: string;
  mode: BuildMode;
  description?: string;
  isTemplate?: boolean;
  forkedFrom?: string | null;
  id?: string;
}): string {
  const id = opts.id ?? newId();
  const now = Date.now();
  db.prepare(
    `INSERT INTO projects (id, workspace_id, title, description, mode, current_version, is_template, forked_from, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
  ).run(id, opts.workspaceId, opts.title, opts.description ?? '', opts.mode, opts.isTemplate ? 1 : 0, opts.forkedFrom ?? null, now, now);
  return id;
}

export function addVersion(projectId: string, files: FileMap, summary: string): VersionInfo {
  const row = db.prepare('SELECT COALESCE(MAX(n), 0) AS n FROM versions WHERE project_id = ?').get(projectId) as Row;
  const n = (row.n as number) + 1;
  const now = Date.now();
  db.prepare('INSERT INTO versions (project_id, n, summary, files_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
    projectId,
    n,
    summary.slice(0, 200),
    JSON.stringify(files),
    now,
  );
  db.prepare('UPDATE projects SET current_version = ?, updated_at = ? WHERE id = ?').run(n, now, projectId);
  return { n, summary, createdAt: now };
}

export function addMessage(m: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string }): ChatMessage {
  const msg: ChatMessage = { ...m, id: m.id ?? newId(), createdAt: Date.now() };
  db.prepare('INSERT INTO messages (id, project_id, role, agent, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    msg.id,
    msg.projectId,
    msg.role,
    msg.agent ?? null,
    msg.content,
    JSON.stringify(msg.meta ?? {}),
    msg.createdAt,
  );
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(msg.createdAt, msg.projectId);
  return msg;
}

export function updateProject(id: string, patch: { title?: string; mode?: BuildMode }) {
  if (patch.title !== undefined) db.prepare('UPDATE projects SET title = ?, updated_at = ? WHERE id = ?').run(patch.title.slice(0, 80), Date.now(), id);
  if (patch.mode !== undefined) db.prepare('UPDATE projects SET mode = ? WHERE id = ?').run(patch.mode, id);
}

export function deleteProject(id: string) {
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
}

export function remixProject(sourceId: string, workspaceId: string): string | null {
  const src = getProjectRow(sourceId);
  if (!src) return null;
  const id = createProject({
    workspaceId,
    title: src.is_template ? src.title : `${src.title}（副本）`,
    description: src.description,
    mode: src.mode,
    forkedFrom: sourceId,
  });
  const files = getFiles(sourceId);
  if (Object.keys(files).length) addVersion(id, files, `基于「${src.title}」创建`);
  return id;
}
