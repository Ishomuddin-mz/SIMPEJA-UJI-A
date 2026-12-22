const START = -Math.PI / 2;

/** Score as a pizza: one slice comes back for every correct answer. */
export function ScorePie({ correct, total, className }: { correct: number; total: number; className?: string }) {
  const count = Math.max(1, total);
  const step = Math.min((Math.PI * 2) / count, Math.PI * 1.9999);
  const point = (r: number, angle: number) => `${(50 + r * Math.cos(angle)).toFixed(2)} ${(50 + r * Math.sin(angle)).toFixed(2)}`;
  const wedge = (r: number, i: number) => {
    const from = START + i * step;
    return `M50 50L${point(r, from)}A${r} ${r} 0 ${step > Math.PI ? 1 : 0} 1 ${point(r, from + step)}Z`;
  };
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={className}>
      <circle cx="50" cy="50" r="48" fill="#f3e2c2" />
      {Array.from({ length: Math.min(correct, count) }, (_, i) => {
        const [x, y] = point(27, START + (i + 0.5) * step).split(" ");
        return (
          <g key={i}>
            <path d={wedge(47, i)} fill="#c87a2a" />
            <path d={wedge(40, i)} fill="#ffc845" />
            <circle cx={x} cy={y} r={Math.min(6, 27 * Math.sin(Math.min(step, 3) / 2) * 0.62).toFixed(2)} fill="#cf3a2c" />
          </g>
        );
      })}
      {count > 1 &&
        Array.from({ length: count }, (_, i) => (
          <path key={i} d={`M50 50L${point(48, START + i * step)}`} stroke="#8d6230" strokeWidth={count > 24 ? 0.8 : 1.6} />
        ))}
      <circle cx="50" cy="50" r="48" fill="none" stroke="#8d6230" strokeWidth="2" />
    </svg>
  );
}
