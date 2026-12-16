import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { addMessage, addVersion, createProject } from './db.ts';
import type { FileMap } from '../src/shared/protocol.ts';

const TEMPLATES = [
  {
    id: 'tpl-pomodoro',
    dir: 'pomodoro',
    title: '番茄专注 · 任务计时',
    description: '25 分钟专注 + 休息循环，附带可持久化的任务清单',
    prompt: '做一个番茄钟应用：专注/短休息/长休息三种模式，环形进度，右侧任务清单可增删勾选，数据保存在本地。',
  },
  {
    id: 'tpl-ledger',
    dir: 'ledger',
    title: '简记 · 个人账本',
    description: '收支记账、分类统计与结余概览',
    prompt: '做一个记账本：可以记录收入和支出、选择分类、显示结余和各分类支出占比，刷新后数据不丢。',
  },
  {
    id: 'tpl-snake',
    dir: 'snake',
    title: '复古贪吃蛇',
    description: '键盘/触屏操控、越吃越快、最高分记录',
    prompt: '做一个复古风格的贪吃蛇小游戏，支持方向键和手机按键，越吃越快，记录最高分。',
  },
];

function readTree(root: string): FileMap {
  const files: FileMap = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else files[relative(root, p).split('\\').join('/')] = readFileSync(p, 'utf8');
    }
  };
  walk(root);
  return files;
}

/** Idempotent: only creates templates that don't exist yet (safe on concurrent cold starts). */
export async function seedTemplates() {
  const base =
    process.env.TEMPLATES_DIR ||
    [resolve(process.cwd(), 'server/templates'), '/var/task/server/templates'].find((p) => existsSync(p)) ||
    resolve('server/templates');
  for (const t of TEMPLATES) {
    const created = await createProject({ id: t.id, workspaceId: '__templates__', title: t.title, description: t.description, mode: 'build', isTemplate: true });
    if (!created) continue;
    const files = readTree(join(base, t.dir));
    await addMessage({ projectId: t.id, role: 'user', content: t.prompt, meta: {} });
    const v = await addVersion(t.id, files, t.description);
    const body = Object.keys(files)
      .map((p) => `<file path="${p}">\n${files[p]}</file>`)
      .join('\n');
    await addMessage({
      projectId: t.id,
      role: 'agent',
      agent: 'alex',
      content: `好的，我来实现「${t.title}」。\n${body}\n已完成：${t.description}。可以直接在右侧预览中体验。\n<suggestions>\n- 添加深色模式\n- 增加数据导出\n- 优化移动端布局\n</suggestions>`,
      meta: { version: v.n },
    });
  }
}
