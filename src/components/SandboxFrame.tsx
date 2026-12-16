declare const __BUILD_ID__: string;
import { useEffect, useRef } from 'react';
import type { FileMap, SelectedElement } from '../shared/protocol';

export interface SandboxError {
  kind: 'compile' | 'runtime';
  message: string;
  stack?: string;
  file?: string;
}

interface Props {
  files: FileMap;
  storageKey: string;
  inspect?: boolean;
  onSelect?: (el: SelectedElement) => void;
  onError?: (e: SandboxError | null) => void;
  reloadKey?: number;
  className?: string;
  style?: React.CSSProperties;
  title?: string;
}

const storeKey = (k: string) => `atoms-demo:sbx:${k}`;

/**
 * Renders a project in an opaque-origin iframe (no allow-same-origin), so the
 * generated app cannot touch this page, its cookies, or the stored API key.
 */
export default function SandboxFrame({ files, storageKey, inspect, onSelect, onError, reloadKey = 0, className, style, title }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const latest = useRef({ files, storageKey, inspect, onSelect, onError });
  latest.current = { files, storageKey, inspect, onSelect, onError };

  const send = (msg: object) => ref.current?.contentWindow?.postMessage({ __atomsHost: true, ...msg }, '*');
  const render = () => {
    let storage = {};
    try {
      storage = JSON.parse(localStorage.getItem(storeKey(latest.current.storageKey)) || '{}');
    } catch {}
    latest.current.onError?.(null);
    send({ type: 'render', files: latest.current.files, storage });
    send({ type: 'inspect', on: !!latest.current.inspect });
  };

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.source !== ref.current?.contentWindow) return;
      const m = ev.data;
      if (!m?.__atomsSandbox) return;
      if (m.type === 'ready') {
        ready.current = true;
        render();
      } else if (m.type === 'storage') {
        try {
          localStorage.setItem(storeKey(latest.current.storageKey), JSON.stringify(m.data));
        } catch {}
      } else if (m.type === 'error') {
        latest.current.onError?.({ kind: m.kind, message: m.message, stack: m.stack, file: m.file });
      } else if (m.type === 'select') {
        latest.current.onSelect?.(m.element);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  // Re-render in place when files change (no iframe reload → fast).
  useEffect(() => {
    if (ready.current) render();
  }, [files]);
  useEffect(() => {
    if (ready.current) send({ type: 'inspect', on: !!inspect });
  }, [inspect]);
  useEffect(() => {
    ready.current = false;
  }, [reloadKey]);

  return (
    <iframe
      key={reloadKey}
      ref={ref}
      title={title ?? 'preview'}
      src={`/sandbox.html?v=${__BUILD_ID__}`}
      sandbox="allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock"
      allow="clipboard-write; fullscreen"
      className={className}
      style={{ border: 0, background: '#fff', ...style }}
    />
  );
}

export function clearSandboxStorage(key: string) {
  localStorage.removeItem(storeKey(key));
}
