const TILES: [letter: string, face: string, foot: string, ink: string][] = [
  ["S", "#0f73d4", "#0a549e", "#ffffff"],
  ["I", "#e13b2b", "#a5281c", "#ffffff"],
  ["M", "#ffc81f", "#d59800", "#16233b"],
  ["P", "#23a455", "#17743b", "#ffffff"],
  ["E", "#0f73d4", "#0a549e", "#ffffff"],
  ["C", "", "", ""],
  ["A", "#e13b2b", "#a5281c", "#ffffff"],
];

/** Seven bricks; the C is a pizza with one of its six slices already eaten. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 492 82" role="img" aria-label="SIMPECA" className={className}>
      {TILES.map(([letter, face, foot, ink], i) =>
        letter === "C" ? (
          <g key={i} transform={`translate(${i * 71 + 33} 44)`}>
            <path d="M0 0 30.3-17.5A35 35 0 1 0 30.3 17.5Z" fill="#c87a2a" />
            <path d="M0 0 25.1-14.5A29 29 0 1 0 25.1 14.5Z" fill="#ffc845" />
            <circle cx="-3" cy="-17" r="5.6" fill="#cf3a2c" />
            <circle cx="-17" cy="2" r="5.6" fill="#cf3a2c" />
            <circle cx="1" cy="18" r="5.6" fill="#cf3a2c" />
          </g>
        ) : (
          <g key={i} transform={`translate(${i * 71} 0)`}>
            <rect x="9" y="2" width="19" height="14" rx="3" fill={foot} />
            <rect x="38" y="2" width="19" height="14" rx="3" fill={foot} />
            <rect y="9" width="66" height="72" rx="11" fill={foot} />
            <rect y="9" width="66" height="65" rx="11" fill={face} />
            <text x="33" y="62" textAnchor="middle" fontSize="56" fill={ink} className="font-display">
              {letter}
            </text>
          </g>
        ),
      )}
    </svg>
  );
}
