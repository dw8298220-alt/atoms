import { AGENTS, type AgentId } from '../shared/protocol';

const FACES: Record<AgentId, { bg: string; face: string }> = {
  mike: { bg: 'linear-gradient(135deg,#fde68a,#f59e0b)', face: '🧭' },
  emma: { bg: 'linear-gradient(135deg,#fbcfe8,#ec4899)', face: '📝' },
  bob: { bg: 'linear-gradient(135deg,#a7f3d0,#10b981)', face: '🏗️' },
  alex: { bg: 'linear-gradient(135deg,#bfdbfe,#3b82f6)', face: '💻' },
};

export default function AgentAvatar({ agent, size = 32 }: { agent: AgentId; size?: number }) {
  const f = FACES[agent];
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full ring-2 ring-white"
      style={{ width: size, height: size, background: f.bg, fontSize: size * 0.5 }}
      title={`${AGENTS[agent].name} · ${AGENTS[agent].role}`}
    >
      <span>{f.face}</span>
    </div>
  );
}

export function TeamStack({ size = 22 }: { size?: number }) {
  return (
    <div className="flex -space-x-1.5">
      {(Object.keys(AGENTS) as AgentId[]).map((a) => (
        <AgentAvatar key={a} agent={a} size={size} />
      ))}
    </div>
  );
}
