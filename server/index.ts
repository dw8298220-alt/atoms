import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addMessage,
  addVersion,
  createProject,
  deleteProject,
  getFiles,
  getMessages,
  getProjectDetail,
  getProjectRow,
  listProjects,
  listTemplates,
  newId,
  remixProject,
  updateProject,
} from './db.ts';
import { configFromHeaders, LlmError, streamChat, testConnection } from './llm.ts';
import { buildAlexMessages, buildPlannerMessages, guessTitle, mikeDispatch } from './agents.ts';
import { seedTemplates } from './seed.ts';
import {
  applyOutput,
  parseAgentOutput,
  type AgentId,
  type BuildMode,
  type FileMap,
  type SelectedElement,
  type StreamEvent,
} from '../src/shared/protocol.ts';

seedTemplates();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));

function workspaceOf(req: Request): string {
  const ws = String(req.headers['x-workspace-id'] || '').trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(ws) ? ws : 'anonymous';
}

function requireOwner(req: Request, res: Response): Record<string, any> | null {
  const row = getProjectRow(String(req.params.id));
  if (!row) {
    res.status(404).json({ error: '项目不存在' });
    return null;
  }
  if (row.is_template || row.workspace_id !== workspaceOf(req)) {
    res.status(403).json({ error: '无权修改此项目，可先「Remix」到自己的工作区' });
    return null;
  }
  return row;
}

const wrap =
  (fn: (req: Request, res: Response) => unknown) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req, res)).catch(next);

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post(
  '/api/llm/test',
  wrap(async (req, res) => {
    try {
      const cfg = configFromHeaders(req.headers);
      res.json(await testConnection(cfg));
    } catch (e: any) {
      res.status(e instanceof LlmError ? e.status : 500).json({ ok: false, error: e.message });
    }
  }),
);

app.get('/api/projects', (req, res) => res.json(listProjects(workspaceOf(req))));
app.get('/api/templates', (_req, res) => res.json(listTemplates()));

app.post('/api/projects', (req, res) => {
  const prompt = String(req.body?.prompt ?? '').trim();
  const mode: BuildMode = req.body?.mode === 'plan' ? 'plan' : 'build';
  const id = createProject({ workspaceId: workspaceOf(req), title: prompt ? guessTitle(prompt) : '未命名项目', mode });
  res.json({ id });
});

app.get('/api/projects/:id', (req, res) => {
  const p = getProjectDetail(req.params.id, workspaceOf(req));
  if (!p) return res.status(404).json({ error: '项目不存在' });
  res.json(p);
});

app.get('/api/projects/:id/files', (req, res) => {
  if (!getProjectRow(req.params.id)) return res.status(404).json({ error: '项目不存在' });
  res.json({ files: getFiles(req.params.id) });
});

app.get('/api/projects/:id/versions/:n', (req, res) => {
  const files = getFiles(req.params.id, Number(req.params.n));
  res.json({ files });
});

app.patch('/api/projects/:id', (req, res) => {
  if (!requireOwner(req, res)) return;
  updateProject(req.params.id as string, { title: req.body?.title, mode: req.body?.mode });
  res.json({ ok: true });
});

app.delete('/api/projects/:id', (req, res) => {
  if (!requireOwner(req, res)) return;
  deleteProject(req.params.id as string);
  res.json({ ok: true });
});

// Manual code edits from the code editor create a new version.
app.put('/api/projects/:id/files', (req, res) => {
  if (!requireOwner(req, res)) return;
  const files = req.body?.files as FileMap;
  if (!files || typeof files !== 'object') return res.status(400).json({ error: 'files 缺失' });
  const version = addVersion(req.params.id as string, files, String(req.body?.summary || '手动编辑代码'));
  res.json({ version });
});

// Restoring never rewrites history: it appends a copy of the old snapshot.
app.post('/api/projects/:id/restore', (req, res) => {
  if (!requireOwner(req, res)) return;
  const n = Number(req.body?.n);
  const files = getFiles(req.params.id as string, n);
  if (!Object.keys(files).length) return res.status(404).json({ error: '版本不存在' });
  const version = addVersion(req.params.id as string, files, `恢复到 v${n}`);
  res.json({ version, files });
});

app.post('/api/projects/:id/remix', (req, res) => {
  const id = remixProject(req.params.id, workspaceOf(req));
  if (!id) return res.status(404).json({ error: '项目不存在' });
  res.json({ id });
});

const running = new Set<string>();

app.post(
  '/api/projects/:id/chat',
  wrap(async (req, res) => {
    const row = requireOwner(req, res);
    if (!row) return;
    const projectId = row.id as string;
    const prompt = String(req.body?.prompt ?? '').trim();
    const mode: BuildMode = req.body?.mode === 'plan' ? 'plan' : 'build';
    const selection = (req.body?.selection ?? null) as SelectedElement | null;
    if (!prompt) return res.status(400).json({ error: '请输入需求' });

    let cfg;
    try {
      cfg = configFromHeaders(req.headers);
    } catch (e: any) {
      return res.status(e.status ?? 400).json({ error: e.message });
    }
    if (running.has(projectId)) return res.status(409).json({ error: '该项目正在生成中，请稍候或先停止' });
    running.add(projectId);

    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    const ctrl = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) ctrl.abort();
    });
    const send = (ev: StreamEvent) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };
    const heartbeat = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15000);

    const history = getMessages(projectId);
    const isFirst = !history.some((m) => m.role === 'user');
    let files = getFiles(projectId);
    if (mode !== row.mode) updateProject(projectId, { mode });
    if (isFirst && (row.title === '未命名项目' || !row.title)) {
      const title = guessTitle(prompt);
      updateProject(projectId, { title });
      send({ type: 'title', title });
    }

    send({ type: 'user', message: addMessage({ projectId, role: 'user', content: prompt, meta: { selection } }) });

    // Runs one agent turn, streaming deltas, persisting the final message.
    const runAgent = async (agent: AgentId, messages: Parameters<typeof streamChat>[1], maxTokens: number) => {
      const id = newId();
      send({ type: 'agent_start', agent, id });
      let text = '';
      try {
        for await (const t of streamChat(cfg, messages, { signal: ctrl.signal, maxTokens })) {
          text += t;
          send({ type: 'delta', agent, id, text: t });
        }
      } catch (e: any) {
        const stopped = ctrl.signal.aborted;
        const msg = addMessage({
          id,
          projectId,
          role: 'agent',
          agent,
          content: text,
          meta: stopped ? { stopped: true } : { error: e?.message || String(e) },
        });
        send({ type: 'agent_end', agent, message: msg });
        throw e;
      }
      return { id, text };
    };

    try {
      const dispatch = mikeDispatch(mode, isFirst);
      if (dispatch) {
        const m = addMessage({ projectId, role: 'agent', agent: 'mike', content: dispatch, meta: {} });
        send({ type: 'agent_start', agent: 'mike', id: m.id });
        send({ type: 'agent_end', agent: 'mike', message: m });
      }

      let plan: { emma?: string; bob?: string } | undefined;
      if (mode === 'plan') {
        const emma = await runAgent('emma', buildPlannerMessages('emma', { prompt, files }), 1200);
        send({ type: 'agent_end', agent: 'emma', message: addMessage({ id: emma.id, projectId, role: 'agent', agent: 'emma', content: emma.text, meta: {} }) });
        const bob = await runAgent('bob', buildPlannerMessages('bob', { prompt, files, emma: emma.text }), 1200);
        send({ type: 'agent_end', agent: 'bob', message: addMessage({ id: bob.id, projectId, role: 'agent', agent: 'bob', content: bob.text, meta: {} }) });
        plan = { emma: emma.text, bob: bob.text };
      }

      const alex = await runAgent('alex', buildAlexMessages({ prompt, files, history, plan, selection }), 16000);
      const parsed = parseAgentOutput(alex.text);
      const applied = applyOutput(files, parsed);
      let versionN: number | undefined;
      if (applied.changed) {
        files = applied.files;
        const summary = parsed.prose.at(-1)?.slice(0, 120) || prompt.slice(0, 120);
        const version = addVersion(projectId, files, summary);
        versionN = version.n;
        send({ type: 'version', version, files });
      }
      const truncated = parsed.files.some((f) => !f.done);
      send({
        type: 'agent_end',
        agent: 'alex',
        message: addMessage({
          id: alex.id,
          projectId,
          role: 'agent',
          agent: 'alex',
          content: alex.text,
          meta: { version: versionN, ...(truncated ? { error: '输出被截断：有文件未写完，可发送「继续」让 Alex 补全。' } : {}) },
        }),
      });
    } catch (e: any) {
      if (!ctrl.signal.aborted) send({ type: 'error', message: e?.message || String(e) });
    } finally {
      clearInterval(heartbeat);
      running.delete(projectId);
      send({ type: 'done' });
      res.end();
    }
  }),
);

// ---- static frontend (production) ----
const dist = resolve('dist');
if (existsSync(dist)) {
  // The preview iframe has an opaque ("null") origin, so its module scripts
  // are cross-origin requests and need CORS.
  app.use((req, res, next) => {
    if (req.path.startsWith('/assets/') || req.path === '/sandbox.html') res.setHeader('access-control-allow-origin', '*');
    next();
  });
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[error]', err?.message || err);
  if (!res.headersSent) res.status(500).json({ error: '服务器内部错误' });
});

const port = Number(process.env.PORT || 8787);
app.listen(port, () => console.log(`Atoms Demo server on http://localhost:${port}`));
