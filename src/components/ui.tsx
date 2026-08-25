import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-ink-700 bg-ink-800/60 backdrop-blur-sm shadow-lg shadow-black/20 ${className}`}>
      {children}
    </div>
  );
}

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const base = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed';
  const variants: Record<string, string> = {
    primary: 'bg-gold-400 text-ink-950 hover:bg-gold-300 font-semibold',
    secondary: 'bg-ink-700 text-mist-100 hover:bg-ink-600 border border-ink-600',
    ghost: 'text-mist-300 hover:text-mist-100 hover:bg-ink-700',
    danger: 'bg-loss-400/10 text-loss-400 border border-loss-400/30 hover:bg-loss-400/20',
  };
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={`w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-mist-100 placeholder:text-mist-400 focus:border-gold-400 focus:outline-none ${props.className ?? ''}`}
    />
  );
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`w-full rounded-lg border border-ink-600 bg-ink-900 px-3 py-2 text-sm text-mist-100 focus:border-gold-400 focus:outline-none ${props.className ?? ''}`}
    />
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mist-400">{children}</label>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'buy' | 'sell' | 'profit' | 'loss' }) {
  const tones: Record<string, string> = {
    neutral: 'bg-ink-700 text-mist-300',
    buy: 'bg-teal-400/10 text-teal-400 border border-teal-400/30',
    sell: 'bg-gold-400/10 text-gold-400 border border-gold-400/30',
    profit: 'bg-profit-400/10 text-profit-400 border border-profit-400/30',
    loss: 'bg-loss-400/10 text-loss-400 border border-loss-400/30',
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function MinSlider({
  label, min, max, value, onChange, format,
}: {
  label: string; min: number; max: number; value: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  const fmt = format ?? ((v: number) => v.toLocaleString());
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-mist-400">{label}</span>
        <span className="font-mono-num text-xs font-semibold text-gold-400">{fmt(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-ink-600 accent-gold-400"
      />
      <div className="mt-1 flex justify-between font-mono-num text-[10px] text-mist-400/70">
        <span>{fmt(min)}</span>
        <span>{fmt(max)}</span>
      </div>
    </div>
  );
}

export function Pagination({
  page, pageSize, totalItems, onPageChange, onPageSizeChange, itemLabel = 'entries', pageSizeOptions = [10, 25, 50, 100],
}: {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
  itemLabel?: string;
  pageSizeOptions?: number[];
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalItems);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-700 pt-3 text-sm text-mist-400">
      <div className="flex items-center gap-2">
        <span>Show</span>
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-mist-100 focus:border-gold-400 focus:outline-none"
        >
          {pageSizeOptions.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <span>{itemLabel}</span>
      </div>
      <span className="font-mono-num text-xs">Showing {start} to {end} of {totalItems}</span>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="rounded-lg px-2 py-1 text-xs text-mist-300 hover:bg-ink-700 disabled:opacity-30"
        >
          Prev
        </button>
        <span className="px-2 text-xs font-mono-num">{page} / {totalPages}</span>
        <button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="rounded-lg px-2 py-1 text-xs text-mist-300 hover:bg-ink-700 disabled:opacity-30"
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-ink-600 py-16 text-center">
      <p className="font-display text-lg text-mist-100">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-mist-400">{body}</p>
    </div>
  );
}
