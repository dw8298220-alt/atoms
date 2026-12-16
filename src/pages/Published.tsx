import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SandboxFrame from '../components/SandboxFrame';
import { api } from '../lib/api';
import type { FileMap } from '../shared/protocol';
import { LogoMark } from '../components/Logo';

/** Full-screen published app (发布). */
export default function Published() {
  const { id = '' } = useParams();
  const [files, setFiles] = useState<FileMap | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.getFiles(id).then((r) => setFiles(r.files)).catch((e) => setErr(e.message));
  }, [id]);
  if (err) return <div className="flex h-full items-center justify-center text-mute">{err}</div>;
  return (
    <div className="relative h-full bg-white">
      {files && <SandboxFrame files={files} storageKey={`pub-${id}`} className="h-full w-full" title="app" />}
      <Link to={`/share/${id}`} className="fixed right-4 bottom-4 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs shadow-lg ring-1 ring-black/10 backdrop-blur">
        <LogoMark className="h-4 w-4" /> Built with Atoms Demo
      </Link>
    </div>
  );
}
