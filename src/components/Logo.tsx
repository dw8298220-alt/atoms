export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="12" cy="17" r="9" fill="currentColor" />
      <circle cx="22.5" cy="9.5" r="5.5" fill="currentColor" opacity=".8" />
      <circle cx="24.5" cy="23" r="3.6" fill="currentColor" opacity=".55" />
    </svg>
  );
}

export default function Logo() {
  return (
    <div className="flex items-center gap-2 text-ink">
      <LogoMark />
      <span className="text-[19px] font-semibold tracking-tight">Atoms Demo</span>
    </div>
  );
}
