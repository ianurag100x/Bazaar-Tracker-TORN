const MINUS = "−";

/** $1,234,567 or compact $48.21M / $312K. Negative values use a real minus sign. */
export function formatMoney(n: number, opts: { compact?: boolean; signed?: boolean } = {}): string {
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? MINUS : opts.signed && n > 0 ? "+" : "";
  const abs = Math.abs(n);
  if (opts.compact) {
    if (abs >= 1e9) return `${sign}$${trim(abs / 1e9, 2)}B`;
    if (abs >= 1e6) return `${sign}$${trim(abs / 1e6, 2)}M`;
    if (abs >= 1e3) return `${sign}$${trim(abs / 1e3, 1)}K`;
    return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
  }
  return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: abs < 100 ? 2 : 0 })}`;
}

function trim(n: number, digits: number): string {
  return n.toFixed(digits).replace(/\.?0+$/, "");
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** 0.059 → "5.9%" ; signed adds "+" for gains. */
export function formatPct(n: number, opts: { signed?: boolean; digits?: number } = {}): string {
  if (!Number.isFinite(n)) return "—";
  const v = (n * 100).toFixed(opts.digits ?? 1);
  if (n < 0) return `${MINUS}${v.slice(1)}%`;
  return `${opts.signed && n > 0 ? "+" : ""}${v}%`;
}

type TctStyle = "date" | "datetime" | "time" | "short" | "long";

/** Formats in Torn City Time (UTC). */
export function formatTct(iso: string | Date, style: TctStyle = "datetime"): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(d.getTime())) return "—";
  const base: Intl.DateTimeFormatOptions = { timeZone: "UTC" };
  const opts: Record<TctStyle, Intl.DateTimeFormatOptions> = {
    date: { ...base, month: "short", day: "numeric" },
    datetime: { ...base, month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
    time: { ...base, hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
    short: { ...base, month: "short", day: "numeric", year: "numeric" },
    long: { ...base, weekday: "long", month: "long", day: "numeric", year: "numeric" },
  };
  return new Intl.DateTimeFormat("en-US", opts[style]).format(d);
}

export function formatHold(ms: number): string {
  const hours = ms / 3_600_000;
  if (hours < 1) return `${Math.max(0, Math.round(ms / 60_000))}m`;
  if (hours < 48) return `${hours.toFixed(1).replace(/\.0$/, "")}h`;
  return `${(hours / 24).toFixed(1).replace(/\.0$/, "")}d`;
}

/** "4 min ago", "2h ago", "3 days ago" */
export function formatAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "never";
  const s = Math.max(0, (now.getTime() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}
