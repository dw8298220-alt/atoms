import { useEffect, useMemo, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import TaskList, { type Task } from './components/TaskList';
import { useLocalState } from './lib/storage';

type Phase = 'focus' | 'short' | 'long';
const DURATION: Record<Phase, number> = { focus: 25 * 60, short: 5 * 60, long: 15 * 60 };
const LABEL: Record<Phase, string> = { focus: '专注', short: '短休息', long: '长休息' };

export default function App() {
  const [phase, setPhase] = useState<Phase>('focus');
  const [left, setLeft] = useState(DURATION.focus);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useLocalState<number>('pomo.done', 3);
  const [tasks, setTasks] = useLocalState<Task[]>('pomo.tasks', [
    { id: 1, title: '整理本周需求文档', pomos: 2, done: false },
    { id: 2, title: '评审设计稿', pomos: 1, done: true },
    { id: 3, title: '写周报', pomos: 1, done: false },
  ]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    if (left > 0 || !running) return;
    setRunning(false);
    if (phase === 'focus') {
      setDone((d) => d + 1);
      switchPhase((done + 1) % 4 === 0 ? 'long' : 'short');
    } else switchPhase('focus');
  }, [left]);

  function switchPhase(p: Phase) {
    setPhase(p);
    setLeft(DURATION[p]);
    setRunning(false);
  }

  const progress = 1 - left / DURATION[phase];
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  const accent = phase === 'focus' ? '#e4572e' : '#2a9d8f';
  const R = 118;
  const C = useMemo(() => 2 * Math.PI * R, []);

  return (
    <div className="min-h-screen bg-[#faf7f2] text-stone-800">
      <div className="mx-auto max-w-5xl px-5 py-8">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2 text-lg font-semibold">
            <Timer className="h-5 w-5" style={{ color: accent }} /> 番茄专注
          </div>
          <div className="text-sm text-stone-500">
            今日完成 <b className="text-stone-800">{done}</b> 个番茄
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-[1.1fr_1fr]">
          <section className="rounded-3xl bg-white p-8 shadow-[0_1px_0_rgba(0,0,0,.04),0_12px_40px_-20px_rgba(0,0,0,.25)]">
            <div className="mb-8 flex justify-center gap-1 rounded-full bg-stone-100 p-1">
              {(Object.keys(DURATION) as Phase[]).map((p) => (
                <button
                  key={p}
                  onClick={() => switchPhase(p)}
                  className={`flex-1 rounded-full px-4 py-2 text-sm transition ${phase === p ? 'bg-white font-medium shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                >
                  {LABEL[p]}
                </button>
              ))}
            </div>
            <div className="relative mx-auto h-[280px] w-[280px]">
              <svg viewBox="0 0 280 280" className="h-full w-full -rotate-90">
                <circle cx="140" cy="140" r={R} fill="none" stroke="#f1ede6" strokeWidth="14" />
                <circle
                  cx="140" cy="140" r={R} fill="none" stroke={accent} strokeWidth="14" strokeLinecap="round"
                  strokeDasharray={C} strokeDashoffset={C * (1 - progress)}
                  style={{ transition: 'stroke-dashoffset .6s ease, stroke .3s' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="font-mono text-6xl font-semibold tabular-nums tracking-tight">{mm}:{ss}</div>
                <div className="mt-2 flex items-center gap-1 text-sm text-stone-500">
                  {phase === 'focus' ? <Timer className="h-4 w-4" /> : <Coffee className="h-4 w-4" />}
                  {LABEL[phase]}中
                </div>
              </div>
            </div>
            <div className="mt-8 flex items-center justify-center gap-3">
              <button
                onClick={() => setRunning((r) => !r)}
                className="flex h-14 w-40 items-center justify-center gap-2 rounded-full text-white shadow-lg transition active:scale-95"
                style={{ background: accent }}
              >
                {running ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                {running ? '暂停' : '开始'}
              </button>
              <button
                onClick={() => switchPhase(phase)}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition hover:bg-stone-200"
                title="重置"
              >
                <RotateCcw className="h-5 w-5" />
              </button>
            </div>
          </section>

          <TaskList tasks={tasks} onChange={setTasks} accent={accent} />
        </div>
      </div>
    </div>
  );
}
