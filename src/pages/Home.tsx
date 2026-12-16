import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Gamepad2, KeyRound, LayoutDashboard, PanelsTopLeft, Wrench, X } from 'lucide-react';
import Composer from '../components/Composer';
import ProjectCard from '../components/ProjectCard';
import { useProjects } from '../components/Sidebar';
import { TeamStack } from '../components/AgentAvatar';
import { api, projectsChanged } from '../lib/api';
import { hasKey, openSettings, useSettings } from '../lib/settings';
import type { BuildMode, ProjectSummary } from '../shared/protocol';
import { toast } from '../components/Toaster';

const PLACEHOLDERS = ['请Alex创建一个登录页面。', '请Alex做一个记录每天开销的网页。', '请Alex做一个可以拖拽的看板。', '请Alex做一个打砖块小游戏。'];

const CHIPS = [
  { icon: PanelsTopLeft, label: '落地页', prompt: '为一家手冲咖啡品牌做一个产品落地页：首屏大标题、产品卡片、用户评价、订阅表单，风格温暖克制。' },
  { icon: Gamepad2, label: '游戏', prompt: '做一个打砖块小游戏：键盘和鼠标控制挡板，有关卡、分数和生命值，记录最高分。' },
  { icon: LayoutDashboard, label: '仪表盘', prompt: '做一个 SaaS 运营数据仪表盘：KPI 卡片、近 30 天趋势折线图（用 SVG 绘制）、渠道占比和最近订单表格，支持日期范围切换。' },
  { icon: Wrench, label: '工具', prompt: '做一个 Markdown 笔记应用：左侧笔记列表可搜索，中间编辑、右侧实时预览，自动保存到本地。' },
];

export default function Home() {
  const nav = useNavigate();
  const settings = useSettings();
  const projects = useProjects();
  const [templates, setTemplates] = useState<ProjectSummary[]>([]);
  const [tab, setTab] = useState<'discover' | 'projects' | 'templates'>('discover');
  const [value, setValue] = useState('');
  const [mode, setMode] = useState<BuildMode>(() => (localStorage.getItem('atoms-demo:mode') as BuildMode) || 'build');
  const [ph, setPh] = useState(0);
  const [hideBar, setHideBar] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.listTemplates().then(setTemplates).catch(() => {});
    const t = setInterval(() => setPh((x) => (x + 1) % PLACEHOLDERS.length), 3500);
    return () => clearInterval(t);
  }, []);

  function changeMode(m: BuildMode) {
    setMode(m);
    localStorage.setItem('atoms-demo:mode', m);
  }

  async function submit(attachments: string) {
    if (!hasKey()) return openSettings('先填写你的模型 API Key 才能让智能体团队开工；也可以先打开下方「模板」直接体验。');
    setBusy(true);
    try {
      const prompt = value.trim() + attachments;
      const { id } = await api.createProject(prompt, mode);
      sessionStorage.setItem(`atoms-demo:pending:${id}`, JSON.stringify({ prompt, mode }));
      projectsChanged();
      nav(`/chat/${id}`);
    } catch (e: any) {
      toast(e.message, 'err');
      setBusy(false);
    }
  }

  const list = tab === 'projects' ? projects : templates;
  const showTabs = projects.length > 0;

  return (
    <div className="mx-auto flex min-h-full max-w-[1100px] flex-col px-5 pb-10">
      <div className="hidden justify-end pt-4 md:flex">
        <button onClick={() => openSettings()}
          className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm ring-1 ring-line hover:ring-zinc-300">
          <KeyRound className="h-4 w-4" />
          {hasKey(settings) ? <span className="max-w-[160px] truncate font-medium">{settings.model}</span> : '模型设置'}
          <span className={`h-1.5 w-1.5 rounded-full ${hasKey(settings) ? 'bg-emerald-500' : 'bg-rose-500'}`} />
        </button>
      </div>

      <div className="mt-8 flex flex-col items-center md:mt-[9vh]">
        <div className="mb-5 flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 text-xs text-zinc-600 ring-1 ring-line">
          <TeamStack size={20} /> Mike · Emma · Bob · Alex 随时待命
        </div>
        <h1 className="mb-8 text-center text-[34px] font-bold tracking-tight sm:text-[44px]">输入想法，产出产品。开始吧。</h1>

        <div className="w-full max-w-[760px]">
          <div className="rounded-[28px] bg-[#ebebea]">
            <Composer big autoFocus value={value} onChange={setValue} onSubmit={submit} mode={mode} onModeChange={changeMode}
              placeholder={PLACEHOLDERS[ph]} running={busy} />
            {!hideBar && (
              <div className="flex items-center gap-3 px-5 py-3 text-sm text-zinc-600">
                <KeyRound className="h-4 w-4" />
                <button onClick={() => openSettings()} className="flex-1 text-left hover:text-ink">
                  {hasKey(settings) ? `已连接 ${settings.model} · 点击切换模型` : '连接你自己的模型（DeepSeek / OpenAI / Claude / 兼容接口）'}
                </button>
                <button onClick={() => setHideBar(true)} className="text-zinc-400 hover:text-ink"><X className="h-4 w-4" /></button>
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {CHIPS.map((c) => (
            <button key={c.label} onClick={() => setValue(c.prompt)}
              className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-[15px] shadow-[0_1px_2px_rgba(0,0,0,.04)] ring-1 ring-line transition hover:ring-zinc-300">
              <c.icon className="h-4 w-4" strokeWidth={1.7} /> {c.label}
            </button>
          ))}
        </div>
      </div>

      <section className="mt-[12vh] rounded-[28px] bg-white p-5 ring-1 ring-black/[.03] sm:p-7">
        <div className="mb-4 flex items-center">
          <div className="flex gap-1">
            {(showTabs ? (['discover', 'projects', 'templates'] as const) : (['discover', 'templates'] as const)).map((t) => (
              <button key={t} onClick={() => setTab(t)}
                className={`rounded-full px-4 py-1.5 text-[15px] transition ${tab === t ? 'bg-zinc-100 font-medium' : 'text-zinc-500 hover:text-ink'}`}>
                {{ discover: '发现', projects: '项目', templates: '模板' }[t]}
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <Link to={tab === 'projects' ? '/projects' : '/discover'} className="flex items-center gap-0.5 text-[15px] hover:underline">
            查看全部 <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        {list.length === 0 ? (
          <div className="py-12 text-center text-sm text-mute">这里还空着，先在上面输入一个想法吧</div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {list.slice(0, 6).map((p) => <ProjectCard key={p.id} p={p} />)}
          </div>
        )}
      </section>
    </div>
  );
}
