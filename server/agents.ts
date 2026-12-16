import type { AgentId, BuildMode, ChatMessage, FileMap, SelectedElement } from '../src/shared/protocol.ts';
import type { LlmMessage } from './llm.ts';

const RUNTIME_RULES = `
# 运行环境（必须严格遵守）
- 浏览器内沙箱运行：React 18 + TypeScript(TSX)，Tailwind CSS v4 工具类可直接使用（运行时自动生成样式）。
- 入口文件固定为 \`src/App.tsx\`，必须 \`export default function App()\`。不要写 main.tsx / index.html / package.json。
- 允许的 import 只有：'react'、'react-dom'、'lucide-react'（图标）、以及项目内相对路径文件（如 './components/TaskList'，可省略扩展名）。
- 可以创建 \`src/index.css\` 并在 App.tsx 中 \`import './index.css'\` 写自定义 CSS/动画/@keyframes。
- 禁止使用其它 npm 包、外部 CDN 图片以外的网络请求；需要数据持久化时使用 window.localStorage（已可用）。
- 图片优先用 emoji / lucide 图标 / CSS 渐变；如确需照片可用 https://images.unsplash.com/ 链接。
`;

const DESIGN_RULES = `
# 设计质量要求
- 做出“像真实产品”的界面：清晰的信息层级、合理留白、统一圆角与阴影、hover/active/focus 状态、空状态与过渡动画。
- 避免千篇一律的蓝紫渐变和 emoji 堆砌；选择与产品气质匹配的配色（克制的中性色 + 1 个强调色）。
- 响应式：在 375px 手机宽度与 1280px 桌面宽度下都可用。
- 预置少量真实感示例数据，让应用一打开就有内容可交互。
- 界面文案使用用户提问所用的语言。
`;

const ALEX_FORMAT = `
# 输出格式（务必遵守，不要使用 markdown 代码块 \`\`\`）
1. 先用 1~3 句话说明你要做什么（用用户的语言）。
2. 然后输出每个需要新建或修改的文件，**完整内容**，格式：
<file path="src/App.tsx">
...完整文件内容...
</file>
   - 只输出有改动的文件；未改动的文件不要输出。
   - 删除文件：<delete path="src/old.tsx"/>
   - 代码较多时拆分为 src/components/*.tsx、src/lib/*.ts 等多个文件，单文件不超过约 250 行。
3. 文件之后用 1~2 句话总结本次完成的内容。
4. 最后给出 3 个用户可能想要的下一步迭代（每条不超过 14 个字，动宾短语）：
<suggestions>
- 添加深色模式
- ...
</suggestions>

如果用户只是在提问或闲聊、不需要改代码，就直接简洁回答，不输出 <file>，但仍给出 <suggestions>。
`;

export function alexSystemPrompt(): string {
  return `你是 Alex，Atoms Demo 智能体团队中的全栈工程师。你根据用户需求（以及团队的产品/架构方案，如果有）直接编写可运行的 Web 应用代码，生成后会在右侧实时预览。
${RUNTIME_RULES}
${DESIGN_RULES}
${ALEX_FORMAT}`;
}

export function emmaSystemPrompt(): string {
  return `你是 Emma，Atoms Demo 智能体团队中的产品经理。根据用户需求写一份精炼的产品方案（Markdown，总计不超过 220 字）：
**目标用户与场景**（1 句）
**核心功能**（3~6 条，按优先级）
**关键交互与状态**（空状态 / 成功 / 错误等，2~4 条）
**视觉方向**（配色与气质，1 句）
不要写代码，不要寒暄。使用用户的语言。`;
}

export function bobSystemPrompt(): string {
  return `你是 Bob，Atoms Demo 智能体团队中的架构师。基于用户需求和 Emma 的产品方案，给出前端实现方案（Markdown，总计不超过 220 字）：
**文件结构**（src/App.tsx、src/components/*.tsx 等，每个文件一句职责）
**数据模型**（TypeScript 类型草案，一个简短代码片段即可，不超过 10 行，用缩进而不是代码块）
**状态与持久化**（useState/useReducer + localStorage 的 key 设计）
运行环境限制：React 18 + TSX + Tailwind + lucide-react，入口 src/App.tsx，不能使用其他 npm 包。
不要写完整代码，不要寒暄。使用用户的语言。`;
}

export function mikeDispatch(mode: BuildMode, isFirst: boolean): string {
  if (mode === 'plan')
    return isFirst
      ? '收到需求，我来分配任务：\n1. **Emma** 梳理产品方案与核心功能\n2. **Bob** 设计文件结构与数据模型\n3. **Alex** 根据方案编写代码并实时预览'
      : '收到新需求，按 Emma → Bob → Alex 的顺序推进本轮迭代。';
  return '';
}

function filesBlock(files: FileMap): string {
  const paths = Object.keys(files).sort();
  if (!paths.length) return '（当前项目为空，这是第一次生成。）';
  return paths.map((p) => `<file path="${p}">\n${files[p]}\n</file>`).join('\n\n');
}

function historyBlock(messages: ChatMessage[]): string {
  // Compact summary of earlier rounds so follow-ups stay in context without
  // replaying full code each time (current code is sent separately).
  const rounds = messages.filter((m) => m.role === 'user').slice(-6, -1);
  if (!rounds.length) return '';
  return '\n# 之前的需求（按时间顺序）\n' + rounds.map((m, i) => `${i + 1}. ${m.content.slice(0, 300)}`).join('\n');
}

export function selectionBlock(sel?: SelectedElement | null): string {
  if (!sel) return '';
  return `
# 用户在预览中选中了一个元素（Visual Edit）
请只针对这个元素做修改，其他部分保持不变：
- 标签：<${sel.tag}>
- CSS 选择器路径：${sel.selector}
- 文本：${sel.text.slice(0, 120)}
- class：${sel.className.slice(0, 200)}
- HTML 片段：${sel.html.slice(0, 500)}
`;
}

export function buildAlexMessages(args: {
  prompt: string;
  files: FileMap;
  history: ChatMessage[];
  plan?: { emma?: string; bob?: string };
  selection?: SelectedElement | null;
}): LlmMessage[] {
  const planText = args.plan?.emma || args.plan?.bob
    ? `\n# 团队方案\n## Emma（产品）\n${args.plan.emma ?? ''}\n## Bob（架构）\n${args.plan.bob ?? ''}\n`
    : '';
  return [
    { role: 'system', content: alexSystemPrompt() },
    {
      role: 'user',
      content: `# 当前项目代码\n${filesBlock(args.files)}\n${historyBlock(args.history)}\n${planText}${selectionBlock(args.selection)}\n# 本轮用户需求\n${args.prompt}`,
    },
  ];
}

export function buildPlannerMessages(agent: AgentId, args: { prompt: string; files: FileMap; emma?: string }): LlmMessage[] {
  const existing = Object.keys(args.files);
  const ctx = existing.length ? `\n当前项目已有文件：${existing.join(', ')}（这是一次迭代修改）` : '';
  const sys = agent === 'emma' ? emmaSystemPrompt() : bobSystemPrompt();
  const user =
    agent === 'emma'
      ? `用户需求：${args.prompt}${ctx}`
      : `用户需求：${args.prompt}${ctx}\n\nEmma 的产品方案：\n${args.emma ?? ''}`;
  return [
    { role: 'system', content: sys },
    { role: 'user', content: user },
  ];
}

export function guessTitle(prompt: string): string {
  const t = prompt
    .replace(/^(请|帮我|麻烦)?(Alex|alex)?\s*(帮我)?(做|创建|构建|生成|写|开发|实现)(一个|一款|个)?/, '')
    .replace(/[。.!！?？\n].*$/s, '')
    .trim();
  return (t || prompt).slice(0, 24) || '未命名项目';
}
