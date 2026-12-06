/**
 * A graduated cylinder from the lab bench. The amber fluid stands at `level`
 * (0..1). Used to show how much collateral each contract holds.
 */
export function Cylinder({ level, id, empty = false }: { level: number; id: string; empty?: boolean }) {
  const top = 36; // inside of the tube
  const bottom = 262;
  const h = bottom - top;
  const fill = Math.max(0, Math.min(1, level));
  const y = bottom - h * fill;
  const ticks = Array.from({ length: 21 }, (_, i) => i);

  return (
    <svg viewBox="0 0 140 300" className="h-full w-full overflow-visible" role="img" aria-label={`${Math.round(fill * 100)}% full`}>
      <defs>
        <clipPath id={`tube-${id}`}>
          <path d={`M44 ${top} H96 V${bottom - 8} Q96 ${bottom} 88 ${bottom} H52 Q44 ${bottom} 44 ${bottom - 8} Z`} />
        </clipPath>
        <linearGradient id={`fluid-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3c96f" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#e0a83a" stopOpacity="0.85" />
          <stop offset="1" stopColor="#a9741f" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={`glass-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e9f1f4" stopOpacity="0.22" />
          <stop offset="0.18" stopColor="#e9f1f4" stopOpacity="0.04" />
          <stop offset="0.8" stopColor="#e9f1f4" stopOpacity="0.02" />
          <stop offset="1" stopColor="#e9f1f4" stopOpacity="0.16" />
        </linearGradient>
      </defs>

      {/* fluid */}
      {!empty && fill > 0 && (
        <g clipPath={`url(#tube-${id})`}>
          <g className="cylinder-fill" style={{ transformOrigin: `70px ${bottom}px` }}>
            <rect x="40" y={y} width="60" height={bottom - y + 4} fill={`url(#fluid-${id})`} />
            {/* meniscus */}
            <ellipse cx="70" cy={y} rx="26" ry="3.2" fill="#ffe2a3" opacity="0.85" />
            <ellipse cx="70" cy={y + 1.5} rx="26" ry="3.2" fill="#b9842a" opacity="0.35" />
            {/* suspended bubbles */}
            {[
              [58, 0.25, 1.6],
              [80, 0.45, 1.1],
              [66, 0.7, 1.3],
              [86, 0.85, 0.9],
            ].map(([x, t, r], i) =>
              y + (bottom - y) * (t as number) < bottom - 6 ? (
                <circle key={i} cx={x} cy={y + (bottom - y) * (t as number)} r={r} fill="#fff4d6" opacity="0.55" />
              ) : null,
            )}
          </g>
        </g>
      )}

      {/* glass body */}
      <path
        d={`M38 ${top - 14} Q38 ${top - 20} 32 ${top - 24} H108 Q102 ${top - 20} 102 ${top - 14} V${bottom - 6} Q102 ${bottom + 6} 88 ${bottom + 6} H52 Q38 ${bottom + 6} 38 ${bottom - 6} Z`}
        fill={`url(#glass-${id})`}
        stroke="#e9f1f4"
        strokeOpacity="0.55"
        strokeWidth="1.2"
      />
      {/* spout */}
      <path d={`M32 ${top - 24} Q28 ${top - 26} 26 ${top - 30}`} fill="none" stroke="#e9f1f4" strokeOpacity="0.55" strokeWidth="1.2" />
      {/* highlight */}
      <path d={`M45 ${top - 6} V${bottom - 14}`} stroke="#ffffff" strokeOpacity="0.18" strokeWidth="3" strokeLinecap="round" />

      {/* graduations */}
      {ticks.map((i) => {
        const ty = bottom - (h * i) / 20;
        const major = i % 4 === 0;
        return (
          <g key={i}>
            <line x1="96" x2={major ? 84 : 89} y1={ty} y2={ty} stroke="#e9f1f4" strokeOpacity={major ? 0.6 : 0.35} strokeWidth="0.9" />
            {major && i > 0 && (
              <text x="80" y={ty + 3} textAnchor="end" fontSize="8" fill="#a9c3d3" fontFamily="var(--font-azeret), monospace">
                {i * 5}
              </text>
            )}
          </g>
        );
      })}

      {/* foot */}
      <path d={`M30 ${bottom + 6} H110 L118 ${bottom + 20} H22 Z`} fill="#e9f1f4" fillOpacity="0.06" stroke="#e9f1f4" strokeOpacity="0.45" strokeWidth="1.1" />
    </svg>
  );
}
