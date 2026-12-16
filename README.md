# Atoms Demo：智能体驱动的应用生成工作台

一句话描述需求，由 Mike / Emma / Bob / Alex 组成的智能体团队规划方案并写出多文件 React 应用，生成的应用在右侧实时运行，可以交互。

- 在线体验：`<部署后填写>`
- 无需注册。未配置 API Key 时，可以先打开「资源 / 模板」中的 3 个示例项目，直接体验预览、查看代码、切换版本和 Remix。

## 功能

| 模块 | 说明 |
| --- | --- |
| 首页 | 居中输入框、示例占位语轮播、快捷场景（落地页 / 游戏 / 仪表盘 / 工具）、发现 / 项目 / 模板卡片（卡片缩略图是实时渲染的） |
| 构建模式 | **构建**：Alex 直接写代码；**计划**：Mike 分配任务，Emma 写产品方案，Bob 做架构设计，Alex 编码，各角色依次流式输出 |
| 工作区 | 左侧对话（智能体卡片、「已处理 N 步」文件写入时间线、后续迭代建议），右侧「预览 / 代码」切换，支持桌面和手机视口 |
| 流式代码 | Alex 写文件时会自动切到代码页，可以实时看到代码逐字写入，完成后自动切回预览 |
| 版本 | 每轮生成都保存一个完整快照（v1、v2…），可以查看历史版本、一键恢复（恢复也追加为新版本，不改写历史） |
| 代码编辑 | CodeMirror 编辑器，手动修改后保存为新版本，可导出源码 |
| **Visual Edit** | 在预览中点选任意元素，带上该元素的选择器和 HTML 片段，让 Alex 只修改这个元素 |
| **报错自愈** | 预览的编译错误或运行时错误会被捕获并展示，可一键「让 Alex 修复」 |
| 分享 / 发布 / Remix | `/share/:id` 是只读工作区，`/p/:id` 是全屏发布页；任何项目或模板都可以 Remix 到自己的工作区继续迭代 |
| 其它 | 语音输入（Web Speech API）、上传文本附件、停止生成、项目重命名和删除 |

## 架构

```
浏览器
├─ 主应用（React + Vite + Tailwind）
│   └─ 模型设置（BYOK）：Key 只存在 localStorage，请求时通过 header 带给服务端
└─ 预览 iframe（sandbox，不含 allow-same-origin，属于不透明源）
    └─ runtime：sucrase 编译 TSX → 内置的 CommonJS 加载器 → React 18 + lucide + Tailwind（随项目打包，不依赖 CDN）
        └─ postMessage：渲染 / 报错 / 点选元素 / localStorage 同步
服务端（Node 24 + Express，单进程）
├─ /api/projects/:id/chat：SSE 编排 Mike → Emma → Bob → Alex，流式转发到模型
├─ LLM 适配层：OpenAI 兼容 + Anthropic 原生，Key 不落库、不写日志
└─ SQLite（node:sqlite）：projects / versions（文件树快照）/ messages
```

### 关键取舍

1. **浏览器内编译沙箱，不做服务端容器**。6–8 小时的原型里，按访客动态拉起容器既不稳定也贵。sucrase 编译只需毫秒级，零冷启动；React、Tailwind、图标库都随项目打包，国内网络也能秒开。iframe 不含 `allow-same-origin`，生成的代码读不到主页面和 API Key。不透明源本身没有 localStorage，所以加了一层 shim，把应用数据同步回宿主保存，生成的应用照样可以持久化。
2. **文本标签协议，不用厂商 Function Calling**。Alex 用 `<file path>…</file>` 和 `<suggestions>` 这类标签输出。任何能流式输出文本的模型（DeepSeek / GPT / Claude / 各类中转）都能稳定遵守。解析器能容忍未闭合的标签，所以可以边流式边展示文件写入进度。
3. **版本即快照**。每个版本保存完整文件树的 JSON，回滚、历史预览、手动编辑、Remix 都只是读取或复制一行数据，没有合并冲突。
4. **BYOK 无状态转发**。服务端只做代理，解决模型接口的 CORS 问题，Key 只在单次请求的内存里使用。
5. **匿名工作区**。首次访问时在浏览器生成一个随机 workspace id，不用注册也能区分各访客的项目。所有访客的项目在「项目」页共享可见（全部 / 我的），但只有创建者能继续对话、改代码、重命名和删除；其他人可以查看或「使用」（Remix 一份到自己的工作区）。

## 本地运行

```bash
npm install
npm run dev          # API :8787 + Vite :5173，打开 http://localhost:5173
# 或生产模式
npm run build && npm start   # http://localhost:8787
```

需要 Node ≥ 22.18（使用原生 TypeScript 类型擦除和 `node:sqlite`，服务端零构建）。

## 部署

### 方式一：Vercel（无需服务器，推荐）

1. 在 Vercel 导入本仓库（Framework 选 Other，其余保持默认；`vercel.json` 已配置构建命令）。
2. 项目 **Storage → Create Database → Neon (Postgres)**，连接到本项目，`DATABASE_URL` 会自动注入。
3. 重新部署（Deployments → Redeploy）。

构建命令 `npm run build:vercel` 通过 [Build Output API](https://vercel.com/docs/build-output-api) 生成：静态前端 + 一个打包好的 Express 函数（支持 SSE 流式，`maxDuration` 300s）。未配置数据库时会退回临时 SQLite（数据会丢失，仅供试跑）。

### 方式二：Docker / 自有服务器

```bash
docker build -t atoms-demo .
docker run -d -p 8787:8787 -v atoms-data:/data atoms-demo
```

数据层同时支持 SQLite（本地、Docker）和 Postgres（设置 `DATABASE_URL`），代码一致。

## 未完成与后续规划（按优先级）

1. **生成质量**：把单次 Alex 输出拆成「计划 → 逐文件生成 → 自检（编译和运行冒烟）→ 自动修复」的闭环。目前报错修复需要用户点一下按钮。
2. **全栈能力**：把沙箱从浏览器内演进到 MicroVM（E2B / Firecracker）热池加通配符预览域名，支持后端代码、数据库和任意 npm 包。
3. **增量编辑**：大文件改用 search/replace diff 协议，减少 token 消耗和输出截断。
4. **协作与账户**：登录后合并匿名工作区，支持团队空间、文件夹、评论。
5. **可观测性**：记录每轮 token、耗时、失败原因，用于评估提示词效果。
