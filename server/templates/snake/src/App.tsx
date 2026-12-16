import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Trophy } from 'lucide-react';
import './index.css';

const N = 20;
type P = { x: number; y: number };
const DIRS: Record<string, P> = {
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 }, s: { x: 0, y: 1 }, a: { x: -1, y: 0 }, d: { x: 1, y: 0 },
};
const randFood = (snake: P[]): P => {
  while (true) {
    const p = { x: Math.floor(Math.random() * N), y: Math.floor(Math.random() * N) };
    if (!snake.some((s) => s.x === p.x && s.y === p.y)) return p;
  }
};
const START: P[] = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];

export default function App() {
  const [snake, setSnake] = useState<P[]>(START);
  const [food, setFood] = useState<P>({ x: 14, y: 10 });
  const [state, setState] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => Number(localStorage.getItem('snake.best') || 0));
  const dir = useRef<P>({ x: 1, y: 0 });
  const queued = useRef<P | null>(null);

  const reset = () => {
    setSnake(START); setFood({ x: 14, y: 10 }); setScore(0);
    dir.current = { x: 1, y: 0 }; queued.current = null; setState('playing');
  };

  const turn = useCallback((d: P) => {
    const cur = queued.current ?? dir.current;
    if (d.x === -cur.x && d.y === -cur.y) return;
    queued.current = d;
    setState((s) => (s === 'ready' ? 'playing' : s));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') { e.preventDefault(); setState((s) => (s === 'playing' ? 'paused' : s === 'paused' ? 'playing' : s)); return; }
      const d = DIRS[e.key];
      if (d) { e.preventDefault(); turn(d); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn]);

  useEffect(() => {
    if (state !== 'playing') return;
    const speed = Math.max(60, 140 - score * 3);
    const t = setInterval(() => {
      if (queued.current) { dir.current = queued.current; queued.current = null; }
      setSnake((s) => {
        const head = { x: s[0].x + dir.current.x, y: s[0].y + dir.current.y };
        if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N || s.some((p) => p.x === head.x && p.y === head.y)) {
          setState('over');
          setBest((b) => { const nb = Math.max(b, score); localStorage.setItem('snake.best', String(nb)); return nb; });
          return s;
        }
        const ate = head.x === food.x && head.y === food.y;
        const next = [head, ...s];
        if (ate) { setScore((x) => x + 1); setFood(randFood(next)); } else next.pop();
        return next;
      });
    }, speed);
    return () => clearInterval(t);
  }, [state, food, score]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0f1a14] p-4 text-[#d9f99d]">
      <div className="mb-4 flex w-full max-w-[420px] items-center justify-between font-mono">
        <div className="text-2xl font-bold tracking-widest">SNAKE</div>
        <div className="flex gap-4 text-sm">
          <span>分数 <b className="text-white">{score}</b></span>
          <span className="flex items-center gap-1"><Trophy className="h-4 w-4" /> {best}</span>
        </div>
      </div>
      <div className="board relative aspect-square w-full max-w-[420px] rounded-xl border-2 border-[#365314] bg-[#132a1b]">
        {snake.map((p, i) => (
          <div key={i} className={`cell absolute rounded-[3px] ${i === 0 ? 'bg-[#bef264]' : 'bg-[#84cc16]'}`}
            style={{ left: `${(p.x / N) * 100}%`, top: `${(p.y / N) * 100}%`, width: `${100 / N}%`, height: `${100 / N}%` }} />
        ))}
        <div className="food absolute rounded-full bg-[#f43f5e]"
          style={{ left: `${(food.x / N) * 100}%`, top: `${(food.y / N) * 100}%`, width: `${100 / N}%`, height: `${100 / N}%` }} />
        {state !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-xl bg-black/55 backdrop-blur-[2px]">
            <div className="font-mono text-xl text-white">{state === 'over' ? `游戏结束 · ${score} 分` : state === 'paused' ? '已暂停' : '方向键 / WASD 开始'}</div>
            <button onClick={state === 'paused' ? () => setState('playing') : reset}
              className="flex items-center gap-2 rounded-full bg-[#bef264] px-5 py-2 font-medium text-[#132a1b] transition active:scale-95">
              {state === 'over' ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {state === 'over' ? '再来一局' : state === 'paused' ? '继续' : '开始游戏'}
            </button>
          </div>
        )}
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 md:hidden">
        <span />
        <button className="pad" onClick={() => turn(DIRS.ArrowUp)}>▲</button>
        <span />
        <button className="pad" onClick={() => turn(DIRS.ArrowLeft)}>◀</button>
        <button className="pad" onClick={() => setState((s) => (s === 'playing' ? 'paused' : 'playing'))}><Pause className="mx-auto h-4 w-4" /></button>
        <button className="pad" onClick={() => turn(DIRS.ArrowRight)}>▶</button>
        <span />
        <button className="pad" onClick={() => turn(DIRS.ArrowDown)}>▼</button>
      </div>
      <p className="mt-4 font-mono text-xs text-[#4d7c0f]">空格键暂停 · 吃得越多越快</p>
    </div>
  );
}
