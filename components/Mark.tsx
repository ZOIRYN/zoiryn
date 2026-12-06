/**
 * The ZOIRYN mark: a radiolarian seen from above. Eight spines, one for each plate
 * of an agent's life, around a lattice shell and an octagonal core.
 * Below 28px the pores drop out so the silhouette stays clean.
 */
export function Mark({ size = 40, className = "", title = "ZOIRYN" }: { size?: number; className?: string; title?: string }) {
  const small = size < 28;
  const spines = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4 - Math.PI / 2);
  const pores = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4 - Math.PI / 2 + Math.PI / 8);
  const oct = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    return `${32 + Math.cos(a) * 8.5},${32 + Math.sin(a) * 8.5}`;
  }).join(" ");
  const sw = small ? 3 : 2;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeLinecap="round" className={className} role="img" aria-label={title}>
      <circle cx="32" cy="32" r="17.5" strokeWidth={sw} />
      {spines.map((a, i) => (
        <g key={i}>
          <line x1={32 + Math.cos(a) * 17.5} y1={32 + Math.sin(a) * 17.5} x2={32 + Math.cos(a) * (i % 2 ? 26 : 29)} y2={32 + Math.sin(a) * (i % 2 ? 26 : 29)} strokeWidth={sw} />
          {!small && <circle cx={32 + Math.cos(a) * (i % 2 ? 26 : 29)} cy={32 + Math.sin(a) * (i % 2 ? 26 : 29)} r="1.6" fill="currentColor" stroke="none" />}
        </g>
      ))}
      {!small &&
        pores.map((a, i) => <circle key={i} cx={32 + Math.cos(a) * 13.2} cy={32 + Math.sin(a) * 13.2} r="2.3" strokeWidth="1.3" />)}
      <polygon points={oct} strokeWidth={small ? 2.6 : 1.7} />
      <circle cx="32" cy="32" r={small ? 3 : 2.4} fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Mark size={38} className="text-print" />
      <span className="font-display text-[27px] italic leading-none tracking-[0.01em]">Zoiryn</span>
    </span>
  );
}
