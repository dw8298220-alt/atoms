import { useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Plus, Trash2, Wallet } from 'lucide-react';

type Kind = 'expense' | 'income';
interface Entry {
  id: number;
  kind: Kind;
  amount: number;
  category: string;
  note: string;
  date: string;
}

const CATS: Record<Kind, { name: string; icon: string; color: string }[]> = {
  expense: [
    { name: '餐饮', icon: '🍜', color: '#f97316' },
    { name: '交通', icon: '🚇', color: '#0ea5e9' },
    { name: '购物', icon: '🛍️', color: '#a855f7' },
    { name: '居住', icon: '🏠', color: '#14b8a6' },
    { name: '娱乐', icon: '🎬', color: '#ef4444' },
  ],
  income: [
    { name: '工资', icon: '💼', color: '#22c55e' },
    { name: '副业', icon: '🧩', color: '#84cc16' },
  ],
};
const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const SEED: Entry[] = [
  { id: 1, kind: 'income', amount: 12000, category: '工资', note: '12 月工资', date: daysAgo(6) },
  { id: 2, kind: 'expense', amount: 3200, category: '居住', note: '房租', date: daysAgo(6) },
  { id: 3, kind: 'expense', amount: 38, category: '餐饮', note: '午饭', date: daysAgo(1) },
  { id: 4, kind: 'expense', amount: 6, category: '交通', note: '地铁', date: daysAgo(1) },
  { id: 5, kind: 'expense', amount: 299, category: '购物', note: '冬季外套', date: daysAgo(3) },
  { id: 6, kind: 'expense', amount: 88, category: '娱乐', note: '电影 ×2', date: daysAgo(2) },
];

function load(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem('ledger.entries') || '') as Entry[];
  } catch {
    return SEED;
  }
}

export default function App() {
  const [entries, setEntries] = useState<Entry[]>(load);
  const [kind, setKind] = useState<Kind>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('餐饮');
  const [note, setNote] = useState('');

  const save = (next: Entry[]) => {
    setEntries(next);
    localStorage.setItem('ledger.entries', JSON.stringify(next));
  };

  const totals = useMemo(() => {
    const income = entries.filter((e) => e.kind === 'income').reduce((s, e) => s + e.amount, 0);
    const expense = entries.filter((e) => e.kind === 'expense').reduce((s, e) => s + e.amount, 0);
    const byCat = CATS.expense.map((c) => ({
      ...c,
      value: entries.filter((e) => e.kind === 'expense' && e.category === c.name).reduce((s, e) => s + e.amount, 0),
    }));
    return { income, expense, balance: income - expense, byCat };
  }, [entries]);

  function add() {
    const n = Number(amount);
    if (!n || n <= 0) return;
    save([{ id: Date.now(), kind, amount: n, category, note: note.trim() || category, date: today() }, ...entries]);
    setAmount('');
    setNote('');
  }

  const fmt = (n: number) => '¥' + n.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
  const maxCat = Math.max(1, ...totals.byCat.map((c) => c.value));
  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <div className="mx-auto max-w-5xl px-5 py-8">
        <header className="mb-6 flex items-center gap-2 text-lg font-semibold">
          <Wallet className="h-5 w-5 text-emerald-600" /> 简记 · 个人账本
        </header>

        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-slate-900 p-5 text-white">
            <div className="text-xs text-slate-400">结余</div>
            <div className="mt-2 text-3xl font-semibold tabular-nums">{fmt(totals.balance)}</div>
          </div>
          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="flex items-center gap-1 text-xs text-slate-500"><ArrowDownRight className="h-3.5 w-3.5 text-emerald-600" />收入</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-emerald-600">{fmt(totals.income)}</div>
          </div>
          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="flex items-center gap-1 text-xs text-slate-500"><ArrowUpRight className="h-3.5 w-3.5 text-rose-500" />支出</div>
            <div className="mt-2 text-2xl font-semibold tabular-nums text-rose-500">{fmt(totals.expense)}</div>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-[1fr_1.3fr]">
          <div className="space-y-6">
            <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm">
                {(['expense', 'income'] as Kind[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => { setKind(k); setCategory(CATS[k][0].name); }}
                    className={`rounded-lg py-1.5 transition ${kind === k ? 'bg-white font-medium shadow-sm' : 'text-slate-500'}`}
                  >
                    {k === 'expense' ? '支出' : '收入'}
                  </button>
                ))}
              </div>
              <input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && add()}
                placeholder="0.00"
                inputMode="decimal"
                className="mb-3 w-full rounded-xl border border-slate-200 px-3 py-3 text-2xl font-semibold tabular-nums outline-none focus:border-slate-400"
              />
              <div className="mb-3 flex flex-wrap gap-2">
                {CATS[kind].map((c) => (
                  <button
                    key={c.name}
                    onClick={() => setCategory(c.name)}
                    className={`rounded-full border px-3 py-1 text-sm transition ${category === c.name ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 hover:border-slate-400'}`}
                  >
                    {c.icon} {c.name}
                  </button>
                ))}
              </div>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && add()}
                placeholder="备注（可选）"
                className="mb-4 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-slate-400"
              />
              <button onClick={add} className="flex w-full items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700 active:scale-[.98]">
                <Plus className="h-4 w-4" /> 记一笔
              </button>
            </section>

            <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <h2 className="mb-4 text-sm font-semibold">支出分类</h2>
              <div className="space-y-3">
                {totals.byCat.map((c) => (
                  <div key={c.name}>
                    <div className="mb-1 flex justify-between text-xs"><span>{c.icon} {c.name}</span><span className="tabular-nums text-slate-500">{fmt(c.value)}</span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${(c.value / maxCat) * 100}%`, background: c.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <h2 className="mb-3 text-sm font-semibold">明细（{entries.length}）</h2>
            {sorted.length === 0 && <p className="py-16 text-center text-sm text-slate-400">还没有记录</p>}
            <ul className="divide-y divide-slate-100">
              {sorted.map((e) => {
                const c = CATS[e.kind].find((x) => x.name === e.category);
                return (
                  <li key={e.id} className="group flex items-center gap-3 py-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-lg">{c?.icon ?? '💰'}</div>
                    <div className="flex-1">
                      <div className="text-sm">{e.note}</div>
                      <div className="text-xs text-slate-400">{e.category} · {e.date}</div>
                    </div>
                    <div className={`text-sm font-semibold tabular-nums ${e.kind === 'income' ? 'text-emerald-600' : 'text-slate-800'}`}>
                      {e.kind === 'income' ? '+' : '-'}{fmt(e.amount)}
                    </div>
                    <button onClick={() => save(entries.filter((x) => x.id !== e.id))} className="text-slate-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-500">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
