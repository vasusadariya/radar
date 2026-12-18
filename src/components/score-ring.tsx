/** Fit score as a small ring that fills on first paint (pure CSS, server-renderable). */
export function ScoreRing({ score, size = 40 }: Readonly<{ score: number; size?: number }>) {
  const r = size / 2 - 3.5;
  const c = 2 * Math.PI * r;
  const color = score >= 75 ? "#10b981" : score >= 50 ? "#f59e0b" : "#9ca3af";
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      title={`Fit score ${score}/100`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={3.5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - score / 100)}
          style={{ ["--c" as string]: c, animation: "ring-fill 0.9s cubic-bezier(0.2,0.8,0.2,1) both" }}
        />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular-nums text-fg">{score}</span>
    </div>
  );
}
