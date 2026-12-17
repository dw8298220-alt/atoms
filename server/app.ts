import express from 'express';
import type { Request, Response, NextFunction } from 'express';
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
  ready,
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

const THINKING_CAP = 30000;

type Handler = (req: Request, res: Response) => unknown;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req, res)).catch(next);

function workspaceOf(req: Request): string {
  const ws = String(req.headers['x-workspace-id'] || '').trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(ws) ? ws : 'anonymous';
}

async function requireOwner(req: Request, res: Response): Promise<Record<string, any> | null> {
  const row = await getProjectRow(String(req.params.id));
  if (!row) {
    res.status(404).json({ error: '项目不存在' });
    return null;
  }
  if (Number(row.is_template) || row.workspace_id !== workspaceOf(req)) {
    res.status(403).json({ error: '无权修改此项目，可先「Remix」到自己的工作区' });
    return null;
  }
  return row;
}

let initPromise: Promise<void> | null = null;
function init() {
  initPromise ??= ready()
    .then(() => seedTemplates())
    .catch((e) => {
      initPromise = null;
      throw e;
    });
  return initPromise;
}

const running = new Set<string>();

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  // Everything else needs the database (and seeded templates).
  app.use('/api', (_req, _res, next) => init().then(() => next(), next));

  app.post(
    '/api/llm/test',
    wrap(async (req, res) => {
      try {
        res.json(await testConnection(configFromHeaders(req.headers)));
      } catch (e: any) {
        res.status(e instanceof LlmError ? e.status : 500).json({ ok: false, error: e.message });
      }
    }),
  );

  app.get('/api/projects', wrap(async (req, res) => res.json(await listProjects(workspaceOf(req)))));
  app.get('/api/templates', wrap(async (_req, res) => res.json(await listTemplates())));

  app.post(
    '/api/projects',
    wrap(async (req, res) => {
      const prompt = String(req.body?.prompt ?? '').trim();
      const mode: BuildMode = req.body?.mode === 'plan' ? 'plan' : 'build';
      const id = await createProject({ workspaceId: workspaceOf(req), title: prompt ? guessTitle(prompt) : '未命名项目', mode });
      res.json({ id });
    }),
  );

  app.get(
    '/api/projects/:id',
    wrap(async (req, res) => {
      const p = await getProjectDetail(String(req.params.id), workspaceOf(req));
      if (!p) return res.status(404).json({ error: '项目不存在' });
      res.json(p);
    }),
  );

  app.get(
    '/api/projects/:id/files',
    wrap(async (req, res) => {
      const id = String(req.params.id);
      if (!(await getProjectRow(id))) return res.status(404).json({ error: '项目不存在' });
      res.json({ files: await getFiles(id) });
    }),
  );

  app.get(
    '/api/projects/:id/versions/:n',
    wrap(async (req, res) => res.json({ files: await getFiles(String(req.params.id), Number(req.params.n)) })),
  );

  app.patch(
    '/api/projects/:id',
    wrap(async (req, res) => {
      if (!(await requireOwner(req, res))) return;
      await updateProject(String(req.params.id), { title: req.body?.title, mode: req.body?.mode });
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/projects/:id',
    wrap(async (req, res) => {
      if (!(await requireOwner(req, res))) return;
      await deleteProject(String(req.params.id));
      res.json({ ok: true });
    }),
  );

  // Manual code edits from the code editor create a new version.
  app.put(
    '/api/projects/:id/files',
    wrap(async (req, res) => {
      if (!(await requireOwner(req, res))) return;
      const files = req.body?.files as FileMap;
      if (!files || typeof files !== 'object') return res.status(400).json({ error: 'files 缺失' });
      const version = await addVersion(String(req.params.id), files, String(req.body?.summary || '手动编辑代码'));
      res.json({ version });
    }),
  );

  // Restoring never rewrites history: it appends a copy of the old snapshot.
  app.post(
    '/api/projects/:id/restore',
    wrap(async (req, res) => {
      if (!(await requireOwner(req, res))) return;
      const id = String(req.params.id);
      const n = Number(req.body?.n);
      const files = await getFiles(id, n);
      if (!Object.keys(files).length) return res.status(404).json({ error: '版本不存在' });
      const version = await addVersion(id, files, `恢复到 v${n}`);
      res.json({ version, files });
    }),
  );

  app.post(
    '/api/projects/:id/remix',
    wrap(async (req, res) => {
      const id = await remixProject(String(req.params.id), workspaceOf(req));
      if (!id) return res.status(404).json({ error: '项目不存在' });
      res.json({ id });
    }),
  );

  app.post('/api/projects/:id/chat', wrap(chatHandler));

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    // Log a scrubbed message server-side only; clients get a generic error so
    // database hosts/credentials in driver errors never leave the server.
    const msg = String(err?.message || err)
      .replace(/postgres(ql)?:\/\/[^\s'"]+/gi, 'postgresql://[已隐藏]')
      .replace(/\b(npg|sk|ghp)[-_][A-Za-z0-9_-]{6,}/g, '[已隐藏]');
    console.error('[error]', msg);
    if (!res.headersSent) res.status(500).json({ error: '服务器内部错误，请稍后重试' });
  });
  return app;
}

async function chatHandler(req: Request, res: Response) {
  const row = await requireOwner(req, res);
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
  res.flushHeaders?.();
  const ctrl = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) ctrl.abort();
  });
  const send = (ev: StreamEvent) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(ev)}\n\n`);
  };
  const heartbeat = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15000);

  try {
    const history = await getMessages(projectId);
    const isFirst = !history.some((m) => m.role === 'user');
    let files = await getFiles(projectId);
    if (mode !== row.mode) await updateProject(projectId, { mode });
    if (isFirst && (row.title === '未命名项目' || !row.title)) {
      const title = guessTitle(prompt);
      await updateProject(projectId, { title });
      send({ type: 'title', title });
    }

    send({ type: 'user', message: await addMessage({ projectId, role: 'user', content: prompt, meta: { selection } }) });

    // Runs one agent turn, streaming deltas; on failure persists what it has.
    const runAgent = async (agent: AgentId, messages: Parameters<typeof streamChat>[1], maxTokens: number) => {
      const id = newId();
      send({ type: 'agent_start', agent, id });
      let text = '';
      // Reasoning is forwarded in small batches and kept (capped) with the message.
      let thinking = '';
      let pending = '';
      let lastThink = 0;
      const flushThinking = () => {
        if (pending) send({ type: 'thinking', agent, id, text: pending });
        pending = '';
        lastThink = Date.now();
      };
      const onReasoning = (chunk: string) => {
        if (thinking.length < THINKING_CAP) thinking += chunk;
        pending += chunk;
        if (Date.now() - lastThink > 150) flushThinking();
      };
      try {
        for await (const t of streamChat(cfg, messages, { signal: ctrl.signal, maxTokens, onReasoning })) {
          if (pending) flushThinking();
          text += t;
          send({ type: 'delta', agent, id, text: t });
        }
        flushThinking();
      } catch (e: any) {
        flushThinking();
        const stopped = ctrl.signal.aborted;
        const msg = await addMessage({
          id,
          projectId,
          role: 'agent',
          agent,
          content: text,
          meta: { ...(stopped ? { stopped: true } : { error: e?.message || String(e) }), ...(thinking ? { thinking } : {}) },
        });
        send({ type: 'agent_end', agent, message: msg });
        throw e;
      }
      return { id, text, thinking: thinking || undefined };
    };

    const dispatch = mikeDispatch(mode, isFirst);
    if (dispatch) {
      const m = await addMessage({ projectId, role: 'agent', agent: 'mike', content: dispatch, meta: {} });
      send({ type: 'agent_start', agent: 'mike', id: m.id });
      send({ type: 'agent_end', agent: 'mike', message: m });
    }

    let plan: { emma?: string; bob?: string } | undefined;
    if (mode === 'plan') {
      const emma = await runAgent('emma', buildPlannerMessages('emma', { prompt, files }), 4000);
      send({ type: 'agent_end', agent: 'emma', message: await addMessage({ id: emma.id, projectId, role: 'agent', agent: 'emma', content: emma.text, meta: { thinking: emma.thinking } }) });
      const bob = await runAgent('bob', buildPlannerMessages('bob', { prompt, files, emma: emma.text }), 4000);
      send({ type: 'agent_end', agent: 'bob', message: await addMessage({ id: bob.id, projectId, role: 'agent', agent: 'bob', content: bob.text, meta: { thinking: bob.thinking } }) });
      plan = { emma: emma.text, bob: bob.text };
    }

    const alex = await runAgent('alex', buildAlexMessages({ prompt, files, history, plan, selection }), 16000);
    const parsed = parseAgentOutput(alex.text);
    const applied = applyOutput(files, parsed);
    let versionN: number | undefined;
    if (applied.changed) {
      files = applied.files;
      const summary = parsed.prose.at(-1)?.slice(0, 120) || prompt.slice(0, 120);
      const version = await addVersion(projectId, files, summary);
      versionN = version.n;
      send({ type: 'version', version, files });
    }
    const truncated = parsed.files.some((f) => !f.done);
    send({
      type: 'agent_end',
      agent: 'alex',
      message: await addMessage({
        id: alex.id,
        projectId,
        role: 'agent',
        agent: 'alex',
        content: alex.text,
        meta: { version: versionN, thinking: alex.thinking, ...(truncated ? { error: '输出被截断：有文件未写完，可发送「继续」让 Alex 补全。' } : {}) },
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
}
