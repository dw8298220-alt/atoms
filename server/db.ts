// Data layer with two interchangeable drivers:
//  - SQLite (node:sqlite) for local runs and Docker — zero setup.
//  - Postgres (Neon serverless HTTP driver) when DATABASE_URL is set, which is
//    what serverless hosts like Vercel need (no persistent disk there).
import { randomBytes } from 'node:crypto';
import type {
  BuildMode,
  ChatMessage,
  FileMap,
  ProjectDetail,
  ProjectSummary,
  VersionInfo,
} from '../src/shared/protocol.ts';

type Row = Record<string, any>;
interface Driver {
  dialect: 'sqlite' | 'pg';
  all(sql: string, params?: unknown[]): Promise<Row[]>;
}

const DDL = (pg: boolean) => {
  const ts = pg ? 'BIGINT' : 'INTEGER';
  return [
    `CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      mode TEXT NOT NULL DEFAULT 'build',
      current_version INTEGER NOT NULL DEFAULT 0,
      is_template INTEGER NOT NULL DEFAULT 0,
      forked_from TEXT,
      created_at ${ts} NOT NULL,
      updated_at ${ts} NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_projects_ws ON projects(workspace_id, updated_at DESC)`,
    `CREATE TABLE IF NOT EXISTS versions (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      n INTEGER NOT NULL,
      summary TEXT NOT NULL,
      files_json TEXT NOT NULL,
      created_at ${ts} NOT NULL,
      PRIMARY KEY (project_id, n)
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      agent TEXT,
      content TEXT NOT NULL,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at ${ts} NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, created_at)`,
  ];
};

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon(url);
    const toPg = (q: string) => {
      let i = 0;
      return q.replace(/\?/g, () => `$${++i}`);
    };
    const driver: Driver = {
      dialect: 'pg',
      all: async (q, params = []) => (await sql.query(toPg(q), params)) as Row[],
    };
    for (const stmt of DDL(true)) await driver.all(stmt);
    return driver;
  }

  const { DatabaseSync } = await import('node:sqlite');
  const { mkdirSync } = await import('node:fs');
  const { dirname, resolve } = await import('node:path');
  // On read-only serverless filesystems fall back to /tmp (ephemeral, demo only).
  const path = resolve(process.env.DB_PATH || (process.env.VERCEL ? '/tmp/atoms-demo.db' : 'data/atoms-demo.db'));
  if (process.env.VERCEL) console.warn('[db] DATABASE_URL 未配置，使用临时 SQLite，数据会在实例回收后丢失');
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  for (const stmt of DDL(false)) db.exec(stmt);
  return {
    dialect: 'sqlite',
    all: async (q, params = []) => db.prepare(q).all(...(params as any[])) as Row[],
  };
}

let driverPromise: Promise<Driver> | null = null;
export function ready(): Promise<Driver> {
  driverPromise ??= createDriver().catch((e) => {
    driverPromise = null; // allow retry on next request
    throw e;
  });
  return driverPromise;
}
const q = async (sql: string, params?: unknown[]) => (await ready()).all(sql, params);

export const newId = (bytes = 9) => randomBytes(bytes).toString('base64url');

// Strictly increasing timestamps keep message order stable within a process.
let lastTs = 0;
const now = () => (lastTs = Math.max(Date.now(), lastTs + 1));

function toSummary(r: Row): ProjectSummary {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    mode: r.mode as BuildMode,
    currentVersion: Number(r.current_version),
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
    isTemplate: !!Number(r.is_template),
    forkedFrom: r.forked_from,
  };
}

/** All visitors' projects are shared for viewing; `mine` marks the caller's own (editable) ones. */
export async function listProjects(workspaceId: string): Promise<ProjectSummary[]> {
  // Others' empty projects (nothing generated yet) are hidden to keep the shared list useful.
  const rows = await q('SELECT * FROM projects WHERE is_template = 0 AND (current_version > 0 OR workspace_id = ?) ORDER BY updated_at DESC LIMIT 300', [workspaceId]);
  return rows.map((r) => ({ ...toSummary(r), mine: r.workspace_id === workspaceId }));
}

export async function listTemplates(): Promise<ProjectSummary[]> {
  return (await q('SELECT * FROM projects WHERE is_template = 1 ORDER BY created_at ASC')).map(toSummary);
}

export async function getProjectRow(id: string): Promise<Row | undefined> {
  return (await q('SELECT * FROM projects WHERE id = ?', [id]))[0];
}

export async function getFiles(projectId: string, n?: number): Promise<FileMap> {
  const rows =
    n === undefined
      ? await q('SELECT files_json FROM versions WHERE project_id = ? ORDER BY n DESC LIMIT 1', [projectId])
      : await q('SELECT files_json FROM versions WHERE project_id = ? AND n = ?', [projectId, n]);
  return rows[0] ? JSON.parse(rows[0].files_json) : {};
}

export async function getVersions(projectId: string): Promise<VersionInfo[]> {
  const rows = await q('SELECT n, summary, created_at FROM versions WHERE project_id = ? ORDER BY n ASC', [projectId]);
  return rows.map((r) => ({ n: Number(r.n), summary: r.summary, createdAt: Number(r.created_at) }));
}

function toMessage(r: Row): ChatMessage {
  return {
    id: r.id,
    projectId: r.project_id,
    role: r.role,
    agent: r.agent ?? undefined,
    content: r.content,
    meta: JSON.parse(r.meta_json || '{}'),
    createdAt: Number(r.created_at),
  };
}

export async function getMessages(projectId: string): Promise<ChatMessage[]> {
  return (await q('SELECT * FROM messages WHERE project_id = ? ORDER BY created_at ASC, id ASC', [projectId])).map(toMessage);
}

export async function getProjectDetail(id: string, workspaceId: string): Promise<ProjectDetail | null> {
  const r = await getProjectRow(id);
  if (!r) return null;
  const [files, versions, messages] = await Promise.all([getFiles(id), getVersions(id), getMessages(id)]);
  return { ...toSummary(r), files, versions, messages, canEdit: r.workspace_id === workspaceId && !Number(r.is_template) };
}

/** Returns the id, or null if `opts.id` already exists (idempotent seeding). */
export async function createProject(opts: {
  workspaceId: string;
  title: string;
  mode: BuildMode;
  description?: string;
  isTemplate?: boolean;
  forkedFrom?: string | null;
  id?: string;
}): Promise<string | null> {
  const id = opts.id ?? newId();
  const t = now();
  const rows = await q(
    `INSERT INTO projects (id, workspace_id, title, description, mode, current_version, is_template, forked_from, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id`,
    [id, opts.workspaceId, opts.title, opts.description ?? '', opts.mode, opts.isTemplate ? 1 : 0, opts.forkedFrom ?? null, t, t],
  );
  return rows.length ? id : null;
}

export async function addVersion(projectId: string, files: FileMap, summary: string): Promise<VersionInfo> {
  const t = now();
  const rows = await q(
    `INSERT INTO versions (project_id, n, summary, files_json, created_at)
     SELECT CAST(? AS TEXT), COALESCE(MAX(n), 0) + 1, CAST(? AS TEXT), CAST(? AS TEXT), CAST(? AS BIGINT)
     FROM versions WHERE project_id = ? RETURNING n`,
    [projectId, summary.slice(0, 200), JSON.stringify(files), t, projectId],
  );
  const n = Number(rows[0].n);
  await q('UPDATE projects SET current_version = ?, updated_at = ? WHERE id = ?', [n, t, projectId]);
  return { n, summary, createdAt: t };
}

export async function addMessage(m: Omit<ChatMessage, 'id' | 'createdAt'> & { id?: string }): Promise<ChatMessage> {
  const msg: ChatMessage = { ...m, id: m.id ?? newId(), createdAt: now() };
  await q('INSERT INTO messages (id, project_id, role, agent, content, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    msg.id,
    msg.projectId,
    msg.role,
    msg.agent ?? null,
    msg.content,
    JSON.stringify(msg.meta ?? {}),
    msg.createdAt,
  ]);
  await q('UPDATE projects SET updated_at = ? WHERE id = ?', [msg.createdAt, msg.projectId]);
  return msg;
}

export async function updateProject(id: string, patch: { title?: string; mode?: BuildMode }) {
  if (patch.title !== undefined) await q('UPDATE projects SET title = ?, updated_at = ? WHERE id = ?', [patch.title.slice(0, 80), now(), id]);
  if (patch.mode !== undefined) await q('UPDATE projects SET mode = ? WHERE id = ?', [patch.mode, id]);
}

export async function deleteProject(id: string) {
  await q('DELETE FROM projects WHERE id = ?', [id]);
}

export async function remixProject(sourceId: string, workspaceId: string): Promise<string | null> {
  const src = await getProjectRow(sourceId);
  if (!src) return null;
  const id = (await createProject({
    workspaceId,
    title: Number(src.is_template) ? src.title : `${src.title}（副本）`,
    description: src.description,
    mode: src.mode,
    forkedFrom: sourceId,
  }))!;
  const files = await getFiles(sourceId);
  if (Object.keys(files).length) await addVersion(id, files, `基于「${src.title}」创建`);
  return id;
}
