// Preview runtime. Loaded inside a sandboxed iframe WITHOUT allow-same-origin,
// so generated code cannot read the host page (or the user's API key).
// The host posts the virtual file tree; we compile TSX with sucrase and run it
// with a tiny CommonJS loader. No external CDN is needed.
import '@tailwindcss/browser';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import * as JsxDevRuntime from 'react/jsx-dev-runtime';
import * as Lucide from 'lucide-react';
import { transform } from 'sucrase';

type FileMap = Record<string, string>;
const post = (msg: unknown) => parent.postMessage({ __atomsSandbox: true, ...(msg as object) }, '*');

// ---------- localStorage shim (opaque origins have no storage) ----------
function installStorage(initial: Record<string, string>) {
  const data = new Map<string, string>(Object.entries(initial || {}));
  let timer: number | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => post({ type: 'storage', data: Object.fromEntries(data) }), 150);
  };
  const storage = {
    get length() {
      return data.size;
    },
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    getItem: (k: string) => (data.has(String(k)) ? data.get(String(k))! : null),
    setItem: (k: string, v: string) => {
      data.set(String(k), String(v));
      flush();
    },
    removeItem: (k: string) => {
      data.delete(String(k));
      flush();
    },
    clear: () => {
      data.clear();
      flush();
    },
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      Object.defineProperty(window, name, { value: name === 'localStorage' ? storage : { ...storage }, configurable: true });
    } catch {}
  }
}

// ---------- error reporting ----------
let reported = false;
function reportError(kind: 'compile' | 'runtime', err: unknown, file?: string) {
  if (reported) return;
  reported = true;
  const e = err as any;
  post({ type: 'error', kind, file, message: String(e?.message ?? e), stack: String(e?.stack ?? '').split('\n').slice(0, 8).join('\n') });
}
window.addEventListener('error', (ev) => reportError('runtime', ev.error ?? ev.message));
window.addEventListener('unhandledrejection', (ev) => reportError('runtime', ev.reason));
const origError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  origError(...args);
  post({ type: 'console', level: 'error', text: args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ').slice(0, 500) });
};

// ---------- module loader ----------
const EXTERNALS: Record<string, unknown> = {
  react: React,
  'react-dom': ReactDOM,
  'react-dom/client': ReactDOMClient,
  'react/jsx-runtime': JsxRuntime,
  'react/jsx-dev-runtime': JsxDevRuntime,
  'lucide-react': Lucide,
};
const EXTS = ['', '.tsx', '.ts', '.jsx', '.js', '.css', '.json', '/index.tsx', '/index.ts', '/index.jsx', '/index.js'];

function normalize(path: string): string {
  const parts: string[] = [];
  for (const seg of path.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function createLoader(files: FileMap) {
  const cache = new Map<string, { exports: any }>();

  function resolve(from: string, spec: string): string | null {
    let base: string;
    if (spec.startsWith('.')) base = normalize(from.split('/').slice(0, -1).join('/') + '/' + spec);
    else if (spec.startsWith('@/')) base = normalize('src/' + spec.slice(2));
    else if (spec.startsWith('/')) base = normalize(spec);
    else return null;
    for (const ext of EXTS) if (files[base + ext] !== undefined) return base + ext;
    return null;
  }

  function load(path: string): any {
    const cached = cache.get(path);
    if (cached) return cached.exports;
    const mod = { exports: {} as any };
    cache.set(path, mod);
    const src = files[path];
    if (path.endsWith('.css')) {
      const style = document.createElement('style');
      style.dataset.file = path;
      // Tailwind v4 browser runtime only processes <style type="text/tailwindcss">,
      // so @apply/@theme in generated CSS keeps working.
      style.type = /@(apply|theme|tailwind|import\s+["']tailwindcss)/.test(src) ? 'text/tailwindcss' : 'text/css';
      style.textContent = src.replace(/@import\s+["']tailwindcss["'];?/g, '');
      document.head.appendChild(style);
      return mod.exports;
    }
    if (path.endsWith('.json')) {
      mod.exports = JSON.parse(src);
      return mod.exports;
    }
    let code: string;
    try {
      code = transform(src, {
        transforms: ['typescript', 'jsx', 'imports'],
        jsxRuntime: 'automatic',
        production: true,
        filePath: path,
      }).code;
    } catch (e) {
      reportError('compile', e, path);
      throw e;
    }
    const require = (spec: string) => {
      if (spec in EXTERNALS) return EXTERNALS[spec];
      if (/\.(css|scss)$/.test(spec) && !spec.startsWith('.')) return {}; // ignore package CSS
      const target = resolve(path, spec);
      if (!target) throw new Error(`无法解析模块 "${spec}"（来自 ${path}）。预览环境只支持 react、lucide-react 与项目内文件。`);
      return load(target);
    };
    // eslint-disable-next-line no-new-func
    const fn = new Function('require', 'module', 'exports', 'React', code + `\n//# sourceURL=atoms://${path}`);
    fn(require, mod, mod.exports, React);
    return mod.exports;
  }
  return { load };
}

class Boundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    reportError('runtime', error);
  }
  render() {
    if (this.state.error) return null;
    return this.props.children;
  }
}

let root: ReactDOMClient.Root | null = null;
function render(files: FileMap) {
  reported = false;
  document.querySelectorAll('style[data-file]').forEach((s) => s.remove());
  const entry = ['src/App.tsx', 'src/App.jsx', 'src/App.ts', 'src/App.js', 'App.tsx'].find((p) => files[p] !== undefined);
  if (!entry) {
    document.getElementById('root')!.innerHTML =
      '<div style="font:14px system-ui;color:#888;display:flex;height:100vh;align-items:center;justify-content:center">暂无可预览的内容</div>';
    post({ type: 'rendered' });
    return;
  }
  try {
    const mod = createLoader(files).load(entry);
    const App = mod.default ?? mod.App;
    if (typeof App !== 'function') throw new Error(`${entry} 没有默认导出 React 组件（需要 export default function App）`);
    root?.unmount();
    root = ReactDOMClient.createRoot(document.getElementById('root')!);
    root.render(React.createElement(Boundary, null, React.createElement(App)));
    post({ type: 'rendered' });
  } catch (e) {
    reportError(reported ? 'runtime' : 'runtime', e);
  }
}

// ---------- Visual Edit picker ----------
let inspecting = false;
const box = document.createElement('div');
const label = document.createElement('div');
Object.assign(box.style, {
  position: 'fixed', pointerEvents: 'none', zIndex: '2147483646', border: '2px solid #2563eb',
  background: 'rgba(37,99,235,.08)', borderRadius: '4px', display: 'none', transition: 'all .06s',
});
Object.assign(label.style, {
  position: 'fixed', pointerEvents: 'none', zIndex: '2147483647', background: '#2563eb', color: '#fff',
  font: '600 11px/1.6 system-ui', padding: '0 6px', borderRadius: '4px', display: 'none',
});
document.documentElement.append(box, label);

function selectorOf(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.body && parts.length < 5) {
    let s = cur.tagName.toLowerCase();
    if (cur.id) {
      parts.unshift(`${s}#${cur.id}`);
      break;
    }
    const parent: Element | null = cur.parentElement;
    if (parent) {
      const same = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
      if (same.length > 1) s += `:nth-of-type(${same.indexOf(cur) + 1})`;
    }
    parts.unshift(s);
    cur = parent;
  }
  return parts.join(' > ');
}

function highlight(el: Element | null) {
  if (!el || el === document.documentElement || el === document.body) {
    box.style.display = label.style.display = 'none';
    return;
  }
  const r = el.getBoundingClientRect();
  Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  label.textContent = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '');
  Object.assign(label.style, { display: 'block', left: r.left + 'px', top: Math.max(0, r.top - 20) + 'px' });
}

document.addEventListener('mousemove', (e) => inspecting && highlight(e.target as Element), true);
document.addEventListener(
  'click',
  (e) => {
    if (!inspecting) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.target as HTMLElement;
    post({
      type: 'select',
      element: {
        tag: el.tagName.toLowerCase(),
        text: (el.innerText || el.textContent || '').trim().slice(0, 200),
        className: typeof el.className === 'string' ? el.className : '',
        selector: selectorOf(el),
        html: el.outerHTML.slice(0, 600),
      },
    });
  },
  true,
);

// ---------- host messages ----------
window.addEventListener('message', (ev) => {
  const msg = ev.data;
  if (!msg || msg.__atomsHost !== true) return;
  if (msg.type === 'render') {
    installStorage(msg.storage);
    render(msg.files);
  } else if (msg.type === 'inspect') {
    inspecting = !!msg.on;
    document.documentElement.style.cursor = inspecting ? 'crosshair' : '';
    if (!inspecting) highlight(null);
  }
});

post({ type: 'ready' });
