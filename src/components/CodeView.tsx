import { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { ChevronDown, Download, FileCode2, FileType, Folder, Loader2, Save, Undo2 } from 'lucide-react';
import type { FileMap } from '../shared/protocol';

interface Props {
  files: FileMap;
  streamingPath?: string | null;
  readOnly?: boolean;
  onSave?: (files: FileMap) => Promise<void>;
  projectTitle: string;
}

function langFor(path: string) {
  if (/\.css$/.test(path)) return [css()];
  if (/\.html?$/.test(path)) return [html()];
  return [javascript({ jsx: true, typescript: /\.tsx?$/.test(path) })];
}

function buildTree(paths: string[]) {
  type Node = { name: string; path: string; children: Map<string, Node>; file: boolean };
  const root: Node = { name: '', path: '', children: new Map(), file: false };
  for (const p of paths) {
    let cur = root;
    p.split('/').forEach((seg, i, arr) => {
      const path = arr.slice(0, i + 1).join('/');
      if (!cur.children.has(seg)) cur.children.set(seg, { name: seg, path, children: new Map(), file: i === arr.length - 1 });
      cur = cur.children.get(seg)!;
    });
  }
  return root;
}

export default function CodeView({ files, streamingPath, readOnly, onSave, projectTitle }: Props) {
  const paths = useMemo(() => Object.keys(files).sort((a, b) => (a === 'src/App.tsx' ? -1 : b === 'src/App.tsx' ? 1 : a.localeCompare(b))), [files]);
  const [active, setActive] = useState<string>(paths[0] ?? '');
  const [draft, setDraft] = useState<FileMap>({});
  const [saving, setSaving] = useState(false);
  const [closed, setClosed] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (streamingPath) setActive(streamingPath);
  }, [streamingPath]);
  useEffect(() => {
    if (!files[active] && paths.length) setActive(paths[0]);
  }, [paths]);
  // Drop drafts when the underlying version changes (new generation/restore).
  useEffect(() => setDraft({}), [files]);

  const dirty = Object.keys(draft).filter((p) => draft[p] !== files[p]);
  const value = draft[active] ?? files[active] ?? '';
  const tree = useMemo(() => buildTree(paths), [paths]);

  async function save() {
    if (!onSave || !dirty.length) return;
    setSaving(true);
    try {
      await onSave({ ...files, ...draft });
    } finally {
      setSaving(false);
    }
  }

  function download() {
    // Self-contained export: a JSON bundle of the source tree.
    const blob = new Blob([JSON.stringify({ name: projectTitle, files: { ...files, ...draft } }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${projectTitle.replace(/[\\/:*?"<>|\s]+/g, '-')}.atoms.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const renderNode = (node: ReturnType<typeof buildTree>, depth: number): React.ReactNode =>
    Array.from(node.children.values())
      .sort((a, b) => Number(a.file) - Number(b.file) || a.name.localeCompare(b.name))
      .map((n) =>
        n.file ? (
          <button key={n.path} onClick={() => setActive(n.path)} style={{ paddingLeft: 10 + depth * 12 }}
            className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[13px] ${active === n.path ? 'bg-zinc-200/70 font-medium' : 'hover:bg-zinc-100'}`}>
            {streamingPath === n.path ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" /> : n.name.endsWith('.css') ? <FileType className="h-3.5 w-3.5 shrink-0 text-sky-500" /> : <FileCode2 className="h-3.5 w-3.5 shrink-0 text-blue-500" />}
            <span className="truncate">{n.name}</span>
            {draft[n.path] !== undefined && draft[n.path] !== files[n.path] && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-amber-500" />}
          </button>
        ) : (
          <div key={n.path}>
            <button onClick={() => setClosed((s) => { const x = new Set(s); x.has(n.path) ? x.delete(n.path) : x.add(n.path); return x; })}
              style={{ paddingLeft: 6 + depth * 12 }} className="flex w-full items-center gap-1 rounded-md py-1 text-[13px] text-zinc-600 hover:bg-zinc-100">
              <ChevronDown className={`h-3.5 w-3.5 transition ${closed.has(n.path) ? '-rotate-90' : ''}`} />
              <Folder className="h-3.5 w-3.5" /> {n.name}
            </button>
            {!closed.has(n.path) && renderNode(n, depth + 1)}
          </div>
        ),
      );

  if (!paths.length) return <div className="flex h-full items-center justify-center text-sm text-mute">还没有代码，向智能体描述你的需求吧</div>;

  return (
    <div className="flex h-full">
      <div className="scroll-thin hidden w-52 shrink-0 overflow-y-auto border-r border-line bg-[#fafafa] p-2 sm:block">
        <div className="mb-1 px-2 text-[11px] font-medium tracking-wide text-mute uppercase">文件</div>
        {renderNode(tree, 0)}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-10 items-center gap-2 border-b border-line px-3 text-[13px]">
          <select className="max-w-[45%] truncate bg-transparent font-mono sm:hidden" value={active} onChange={(e) => setActive(e.target.value)}>
            {paths.map((p) => <option key={p}>{p}</option>)}
          </select>
          <span className="hidden truncate font-mono text-zinc-600 sm:inline">{active}</span>
          {streamingPath === active && <span className="flex items-center gap-1 text-xs text-blue-600"><Loader2 className="h-3 w-3 animate-spin" />Alex 正在写入</span>}
          <div className="flex-1" />
          <button onClick={download} title="导出源码" className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100"><Download className="h-4 w-4" /></button>
          {!readOnly && dirty.length > 0 && (
            <>
              <button onClick={() => setDraft({})} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1 ring-line hover:bg-zinc-50"><Undo2 className="h-3 w-3" />撤销</button>
              <button onClick={save} disabled={saving} className="flex items-center gap-1 rounded-full bg-ink px-3 py-1 text-xs text-white">
                {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} 保存为新版本（{dirty.length}）
              </button>
            </>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <CodeMirror
            key={active}
            value={value}
            height="100%"
            style={{ height: '100%', fontSize: 13 }}
            extensions={langFor(active)}
            editable={!readOnly && !streamingPath}
            onChange={(v) => setDraft((d) => ({ ...d, [active]: v }))}
            basicSetup={{ foldGutter: true, highlightActiveLine: !streamingPath }}
          />
        </div>
      </div>
    </div>
  );
}
