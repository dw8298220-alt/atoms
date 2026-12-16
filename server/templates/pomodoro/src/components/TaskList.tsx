import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';

export interface Task {
  id: number;
  title: string;
  pomos: number;
  done: boolean;
}

export default function TaskList({ tasks, onChange, accent }: { tasks: Task[]; onChange: (t: Task[]) => void; accent: string }) {
  const [title, setTitle] = useState('');
  const left = tasks.filter((t) => !t.done).length;

  function add() {
    if (!title.trim()) return;
    onChange([{ id: Date.now(), title: title.trim(), pomos: 1, done: false }, ...tasks]);
    setTitle('');
  }

  return (
    <section className="rounded-3xl bg-white p-6 shadow-[0_1px_0_rgba(0,0,0,.04),0_12px_40px_-20px_rgba(0,0,0,.25)]">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-base font-semibold">任务清单</h2>
        <span className="text-xs text-stone-500">{left} 项待完成</span>
      </div>
      <div className="mb-4 flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="接下来要专注做什么？"
          className="flex-1 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none focus:border-stone-400 focus:bg-white"
        />
        <button onClick={add} className="rounded-xl px-3 text-white" style={{ background: accent }} title="添加">
          <Plus className="h-4 w-4" />
        </button>
      </div>
      {tasks.length === 0 && <p className="py-10 text-center text-sm text-stone-400">还没有任务，先添加一个吧 ✍️</p>}
      <ul className="space-y-2">
        {tasks.map((t) => (
          <li key={t.id} className="group flex items-center gap-3 rounded-xl border border-stone-100 px-3 py-2.5 transition hover:border-stone-200">
            <button
              onClick={() => onChange(tasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
              className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${t.done ? 'border-transparent text-white' : 'border-stone-300'}`}
              style={t.done ? { background: accent } : undefined}
            >
              {t.done && <Check className="h-3 w-3" />}
            </button>
            <span className={`flex-1 text-sm ${t.done ? 'text-stone-400 line-through' : ''}`}>{t.title}</span>
            <span className="text-xs text-stone-400">🍅×{t.pomos}</span>
            <button
              onClick={() => onChange(tasks.filter((x) => x.id !== t.id))}
              className="text-stone-300 opacity-0 transition group-hover:opacity-100 hover:text-red-500"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
