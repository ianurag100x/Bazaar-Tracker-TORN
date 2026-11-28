// Small dependency-free SVG charts that read theme colours from CSS variables.

function path(values: number[], max: number, min: number, w: number, h: number, pad = 10): string {
  if (values.length === 0) return "";
  const span = max - min || 1;
  return values
    .map((v, i) => {
      const x = values.length === 1 ? w : (i / (values.length - 1)) * w;
      const y = h - pad - ((v - min) / span) * (h - pad * 2);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

/** Cumulative line with soft fill, plus an optional dashed comparison line. */
export function LineArea({ values, prev, label, height = 200 }: { values: number[]; prev?: number[]; label: string; height?: number }) {
  const W = 640;
  const all = [...values, ...(prev ?? []), 0];
  const max = Math.max(...all);
  const min = Math.min(...all);
  const line = path(values, max, min, W, height);
  const area = line ? `${line} L${W} ${height - 10} L0 ${height - 10} Z` : "";
  const zeroY = height - 10 - ((0 - min) / (max - min || 1)) * (height - 20);
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }}>
      <line x1="0" y1={zeroY} x2={W} y2={zeroY} stroke="var(--line-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      {prev && prev.length > 1 && (
        <path d={path(prev, max, min, W, height)} fill="none" stroke="var(--chart-prev)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
      )}
      {area && <path d={area} fill="var(--chart-fill)" fillOpacity="0.28" />}
      {line && <path d={line} fill="none" stroke="var(--chart-line)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** Vertical bars for a 0..1 series; null = no data that day. Recent bars are highlighted. */
export function RateBars({ values, label, highlightLast = 6 }: { values: (number | null)[]; label: string; highlightLast?: number }) {
  return (
    <div role="img" aria-label={label} className="flex h-[92px] items-end gap-1">
      {values.map((v, i) => {
        const recent = i >= values.length - highlightLast;
        const h = v === null ? 6 : Math.max(8, Math.round(v * 88));
        const color = v === null ? "var(--bar-muted)" : recent ? (v >= 0.84 ? "var(--sell)" : "var(--chart-fill)") : "var(--bar-muted)";
        return <div key={i} className="w-[9px] rounded-[5px]" style={{ height: h, background: color, opacity: v === null ? 0.5 : 1 }} />;
      })}
    </div>
  );
}

/** Horizontal stacked share bar. */
export function ShareBar({ parts, label }: { parts: { key: string; pct: number; color: string }[]; label: string }) {
  return (
    <div role="img" aria-label={label} className="flex h-[22px] gap-[3px]">
      {parts.map((p) => (
        <div key={p.key} className="min-w-[6px] rounded-md" style={{ flex: `${Math.max(p.pct, 0.1)} 1 0`, background: p.color }} />
      ))}
    </div>
  );
}

/** Price history line with buy (circle) / sell (square) markers and dashed target lines. */
export function PriceChart({
  series,
  buys,
  sells,
  buyTarget,
  sellTarget,
  label,
}: {
  series: { t: number; price: number }[];
  buys: { t: number; price: number }[];
  sells: { t: number; price: number }[];
  buyTarget: number | null;
  sellTarget: number | null;
  label: string;
}) {
  const W = 760;
  const H = 250;
  const L = 60;
  const R = 740;
  const T = 20;
  const B = 220;
  const ts = [...series, ...buys, ...sells].map((p) => p.t);
  const ps = [...series, ...buys, ...sells].map((p) => p.price);
  if (buyTarget !== null) ps.push(buyTarget);
  if (sellTarget !== null) ps.push(sellTarget);
  if (ts.length === 0) {
    return <p className="py-16 text-center text-[13px] text-muted">No price history yet. Prices are captured on each sync.</p>;
  }
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  const lo = Math.min(...ps);
  const hi = Math.max(...ps);
  const padP = (hi - lo) * 0.08 || hi * 0.02 || 1;
  const pMin = lo - padP;
  const pMax = hi + padP;
  const X = (t: number) => (t1 === t0 ? (L + R) / 2 : L + ((t - t0) / (t1 - t0)) * (R - L));
  const Y = (p: number) => B - ((p - pMin) / (pMax - pMin)) * (B - T);
  const fmt = (p: number) => (p >= 1e6 ? `$${(p / 1e6).toFixed(2)}M` : p >= 1e3 ? `$${Math.round(p / 1e3)}K` : `$${Math.round(p)}`);
  const line = series.map((p, i) => `${i === 0 ? "M" : "L"}${X(p.t).toFixed(1)} ${Y(p.price).toFixed(1)}`).join(" ");
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full">
      {[pMax, (pMax + pMin) / 2, pMin].map((p, i) => (
        <g key={i}>
          <line x1={L} y1={Y(p)} x2={R} y2={Y(p)} stroke="var(--line)" strokeWidth="1" />
          <text x={L - 8} y={Y(p) + 4} textAnchor="end" fontSize="11" fill="var(--faint)" style={{ fontFamily: "var(--app-font-mono)" }}>
            {fmt(p)}
          </text>
        </g>
      ))}
      {buyTarget !== null && <line x1={L} y1={Y(buyTarget)} x2={R} y2={Y(buyTarget)} stroke="var(--buy)" strokeWidth="1.5" strokeDasharray="6 5" />}
      {sellTarget !== null && <line x1={L} y1={Y(sellTarget)} x2={R} y2={Y(sellTarget)} stroke="var(--sell)" strokeWidth="1.5" strokeDasharray="6 5" />}
      {line && <path d={line} fill="none" stroke="var(--text)" strokeWidth="2" strokeLinejoin="round" />}
      {buys.map((p, i) => (
        <circle key={`b${i}`} cx={X(p.t)} cy={Y(p.price)} r="5.5" fill="var(--buy)" stroke="var(--card)" strokeWidth="2" />
      ))}
      {sells.map((p, i) => (
        <rect key={`s${i}`} x={X(p.t) - 5} y={Y(p.price) - 5} width="10" height="10" rx="2" fill="var(--sell)" stroke="var(--card)" strokeWidth="2" />
      ))}
    </svg>
  );
}
