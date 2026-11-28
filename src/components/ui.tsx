import Link from "next/link";
import type { ReactNode } from "react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function Card({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={cx("flex min-w-0 flex-col gap-3 rounded-[22px] border border-card-border bg-card p-5", className)}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, right }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="text-[20px] font-medium tracking-tight">{title}</h2>
        {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

type Tone = "up" | "down" | "neutral" | "warn";
const toneClass: Record<Tone, string> = { up: "text-profit", down: "text-loss", neutral: "text-muted", warn: "text-warn" };

export function Kpi({ label, value, delta, tone = "neutral", highlight }: { label: string; value: ReactNode; delta?: ReactNode; tone?: Tone; highlight?: boolean }) {
  return (
    <div
      className={cx(
        "flex min-h-[108px] flex-col justify-between gap-3.5 rounded-[18px] px-[18px] py-4",
        highlight ? "bg-accent text-accent-ink" : "border border-card-border bg-card",
      )}
    >
      <span className={cx("text-[13px]", highlight ? "opacity-80" : "text-muted")}>{label}</span>
      <div className="flex items-end justify-between gap-1.5">
        <span className="text-[30px] leading-none tracking-tight">{value}</span>
        {delta && <span className={cx("whitespace-nowrap text-[12.5px]", highlight ? "font-semibold" : toneClass[tone])}>{delta}</span>}
      </div>
    </div>
  );
}

export type PillTone = "sell" | "buy" | "hold" | "loss" | "ok" | "warn";
const dotClass: Record<PillTone, string> = {
  sell: "bg-sell",
  buy: "bg-buy",
  hold: "bg-faint",
  loss: "bg-loss",
  ok: "bg-profit",
  warn: "bg-warn",
};

export function StatusPill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-inset px-2.5 py-[3px] text-xs font-medium">
      <span className={cx("size-1.5 rounded-full", dotClass[tone])} />
      {children}
    </span>
  );
}

export function TypeTag({ type }: { type: "buy" | "sell" }) {
  return (
    <span
      className={cx(
        "inline-block w-11 rounded-md py-[3px] text-center text-[11px] font-bold tracking-wider",
        type === "buy" ? "bg-buy-tint text-buy-ink" : "bg-sell-tint text-sell-ink",
      )}
    >
      {type === "buy" ? "BUY" : "SELL"}
    </span>
  );
}

export function AccentChip({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap rounded-full bg-accent px-2.5 py-[3px] text-xs font-semibold text-accent-ink">{children}</span>;
}

type BtnVariant = "primary" | "accent" | "outline" | "ghost" | "danger";
export function btn(variant: BtnVariant = "outline", size: "md" | "sm" = "md"): string {
  const base = "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap disabled:opacity-60 cursor-pointer";
  const sizes = { md: "min-h-[42px] px-4 text-[13.5px]", sm: "min-h-[34px] px-3.5 text-[13px]" };
  const variants: Record<BtnVariant, string> = {
    primary: "bg-primary text-primary-ink",
    accent: "bg-accent text-accent-ink",
    outline: "border border-line-strong bg-card text-text font-medium",
    ghost: "text-muted font-medium hover:text-text",
    danger: "border border-loss/50 bg-card text-loss font-medium",
  };
  return cx(base, sizes[size], variants[variant]);
}

export function Segmented({ label, options }: { label: string; options: { label: string; href: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex rounded-full bg-inset p-[3px]">
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          aria-current={o.active ? "true" : undefined}
          scroll={false}
          className={cx(
            "flex min-h-[34px] items-center rounded-full px-3 text-[13px]",
            o.active ? "bg-primary font-semibold text-primary-ink" : "font-medium text-muted hover:text-text",
          )}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line-strong bg-card px-6 py-12 text-center">
      <h2 className="text-[20px] font-medium">{title}</h2>
      <p className="max-w-[460px] text-[14px] leading-relaxed text-muted">{body}</p>
      {action}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-[12.5px] text-muted">
      {label}
      {children}
      {hint && <span className="text-[12px] text-faint">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-[42px] w-full rounded-xl border border-line-strong bg-inset px-3 text-[14px] text-text placeholder:text-faint disabled:opacity-60";
