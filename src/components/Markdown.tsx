import type { ReactNode } from 'react';

// Minimal, XSS-safe markdown (builds React elements, never innerHTML).
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    out.push(t.startsWith('**') ? <strong key={`${key}-${i++}`}>{t.slice(2, -2)}</strong> : <code key={`${key}-${i++}`}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let code: string[] | null = null;
  const flushList = () => {
    if (!list) return;
    const k = `l${blocks.length}`;
    const items = list.items.map((it, i) => <li key={i}>{inline(it, `${k}-${i}`)}</li>);
    blocks.push(list.ordered ? <ol key={k}>{items}</ol> : <ul key={k}>{items}</ul>);
    list = null;
  };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (code) {
        blocks.push(<pre key={`c${blocks.length}`}>{code.join('\n')}</pre>);
        code = null;
      } else {
        flushList();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    const li = line.match(/^\s*(?:([-*•])|(\d+)[.)、])\s+(.*)$/);
    if (li) {
      const ordered = !!li[2];
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(li[3]);
      continue;
    }
    flushList();
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const k = `h${blocks.length}`;
      blocks.push(<h4 key={k}>{inline(h[2], k)}</h4>);
    } else if (line.trim()) {
      const k = `p${blocks.length}`;
      blocks.push(<p key={k}>{inline(line, k)}</p>);
    }
  }
  flushList();
  if (code) blocks.push(<pre key="c-end">{(code as string[]).join('\n')}</pre>);
  return <div className={`md ${className}`}>{blocks}</div>;
}
