import Link from "next/link";
import { Bell, Coin, Gear, Search, Trend, Users, Check } from "@/components/icons";
import { cx } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { getLedger } from "@/lib/data/ledger";
import { formatAgo, formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { aggregate, goalPace } from "@/lib/domain/stats";
import { ThemeToggle } from "./ThemeToggle";

export type TabId = "overview" | "trades" | "inventory" | "items" | "watchlist" | "income" | "sync";

const TABS: { id: TabId; label: string; href: string }[] = [
  { id: "overview", label: "Overview", href: "/" },
  { id: "trades", label: "Trades", href: "/trades" },
  { id: "inventory", label: "Inventory", href: "/inventory" },
  { id: "items", label: "Items & prices", href: "/items" },
  { id: "watchlist", label: "Watchlist", href: "/watchlist" },
  { id: "income", label: "Income", href: "/income" },
  { id: "sync", label: "Import & sync", href: "/sync" },
];

function greeting(now: Date): string {
  const h = now.getUTCHours();
  return h < 12 ? "Good morning," : h < 18 ? "Good afternoon," : "Good evening,";
}

/** Reeded hero with greeting (overview) or page title (compact), status chips and folder-tab nav. */
export async function Hero({ active, title, subtitle }: { active: TabId; title?: string; subtitle?: string }) {
  const ledger = await getLedger();
  const { profile, fifo, connection, watchlist, prices } = ledger;
  const now = requestNow();
  const full = !title;
  const name = profile.torn_name || profile.display_name || "trader";
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const mtd = aggregate(fifo.flips, { from: monthStart });
  const last30 = aggregate(fifo.flips, { from: new Date(now.getTime() - 30 * 86_400_000) });
  const pace = profile.monthly_goal ? goalPace(mtd.profit, profile.monthly_goal, now, last30.profit / 30) : null;
  const signals = watchlist.filter((w) => {
    const m = prices[w.item_key];
    return m !== undefined && ((w.sell_target !== null && m >= w.sell_target) || (w.buy_target !== null && m <= w.buy_target));
  }).length;
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(now);

  return (
    <header className="hero px-7 pt-5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3.5">
          <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold text-white">
            <span className="flex size-[26px] items-center justify-center rounded-full bg-accent text-accent-ink">
              <Coin className="size-[15px]" />
            </span>
            Bazaar Flip
          </Link>
          <span className="text-[13px] text-white/80">
            {formatTct(now, "long")} · {formatTct(now, "time")} TCT
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!full && (
            <span className="hidden items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-[13px] sm:flex" style={{ background: "var(--hero-chip)" }}>
              <span className="size-[7px] rounded-full" style={{ background: connection ? "var(--hero-dot)" : "#999" }} />
              {connection ? `Synced ${formatAgo(connection.lastSyncedAt, now)}` : "Torn API not connected"}
            </span>
          )}
          <Link href="/settings#invite" aria-label="Friends and invites" className="glass-btn">
            <Users className="size-[18px]" />
          </Link>
          <Link href="/watchlist" aria-label={`Watchlist alerts, ${signals} active`} className="glass-btn relative">
            <Bell className="size-[18px]" />
            {signals > 0 && <span className="absolute right-2.5 top-2 size-2 rounded-full bg-accent" />}
          </Link>
          <details className="relative">
            <summary
              aria-label="Account menu"
              className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full border-2 border-white/60 bg-surface text-[14px] font-semibold text-text [&::-webkit-details-marker]:hidden"
            >
              {name.slice(0, 2).toUpperCase()}
            </summary>
            <div className="absolute right-0 z-20 mt-2 flex w-60 flex-col gap-1 rounded-2xl border border-line bg-card p-2 text-text shadow-xl">
              <p className="truncate px-3 py-2 text-[12.5px] text-muted">{ledger.user.email}</p>
              <Link href="/settings" className="flex min-h-[40px] items-center gap-2.5 rounded-xl px-3 text-[13.5px] hover:bg-inset">
                <Gear /> Settings
              </Link>
              <ThemeToggle />
              <form action="/auth/sign-out" method="post">
                <button type="submit" className="flex min-h-[40px] w-full items-center rounded-xl px-3 text-left text-[13.5px] text-loss hover:bg-inset">
                  Sign out
                </button>
              </form>
            </div>
          </details>
        </div>
      </div>

      {full ? (
        <>
          <div className="mt-7 flex flex-col gap-0.5">
            <span className="text-[46px] font-light leading-[1.05] tracking-tight">{greeting(now)}</span>
            <span className="text-[46px] font-bold italic leading-[1.1] tracking-tight">{name}</span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <HeroChip>
              <Trend className="size-3.5 text-accent" /> Realized <strong className="font-semibold">{formatMoney(mtd.profit, { compact: true, signed: true })}</strong> in {monthName}
            </HeroChip>
            <HeroChip>
              <Check className="size-3.5 text-accent" /> Win rate <strong className="font-semibold">{formatPct(last30.winRate, { digits: 0 })}</strong>
            </HeroChip>
            {pace && (
              <HeroChip>
                {monthName} goal <strong className="font-semibold">{formatPct(Math.min(pace.pct, 9.99), { digits: 0 })}</strong>
              </HeroChip>
            )}
            <HeroChip>
              <span className="size-[7px] rounded-full" style={{ background: connection ? "var(--hero-dot)" : "#999" }} />
              {connection ? (
                <>
                  Synced <strong className="font-semibold">{formatAgo(connection.lastSyncedAt, now)}</strong>
                </>
              ) : (
                "Torn API not connected"
              )}
            </HeroChip>
          </div>
        </>
      ) : (
        <div className="mt-5 flex flex-col gap-1">
          <h1 className="text-[36px] font-semibold leading-[1.1] tracking-tight">{title}</h1>
          {subtitle && <p className="text-[14px] text-white/80">{subtitle}</p>}
        </div>
      )}

      <div className={cx("flex flex-wrap items-end justify-between gap-3", full ? "mt-8" : "mt-5")}>
        <nav aria-label="Main" className="flex flex-wrap items-end gap-0.5">
          {TABS.map((t) =>
            t.id === active ? (
              <Link
                key={t.id}
                href={t.href}
                aria-current="page"
                className="flex min-h-[46px] items-center gap-2 rounded-t-[14px] bg-surface px-5 font-semibold text-text"
              >
                <span className="size-1.5 rounded-full bg-sell" />
                {t.label}
                {t.id === "watchlist" && signals > 0 && <TabBadge n={signals} />}
              </Link>
            ) : (
              <Link key={t.id} href={t.href} className="flex min-h-[46px] items-center gap-1.5 px-3.5 font-medium text-white/90 hover:text-white">
                {t.label}
                {t.id === "watchlist" && signals > 0 && <TabBadge n={signals} />}
                {t.id === "sync" && ledger.reviewCount > 0 && <TabBadge n={ledger.reviewCount} />}
              </Link>
            ),
          )}
        </nav>
        <form action="/trades" method="get" className="mb-2.5 flex min-h-[40px] items-center gap-2 rounded-full bg-white px-4 text-[13.5px] text-[#141414]">
          <label htmlFor="hero-search" className="sr-only">
            Search trades
          </label>
          <input id="hero-search" name="q" placeholder="Search item or trader" className="w-44 bg-transparent font-semibold placeholder:font-semibold placeholder:text-[#141414] focus:outline-none" />
          <Search className="size-[15px]" />
        </form>
      </div>
    </header>
  );
}

function HeroChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1.5 text-[13px]" style={{ background: "var(--hero-chip)" }}>
      {children}
    </span>
  );
}

function TabBadge({ n }: { n: number }) {
  return <span className="rounded-full bg-accent px-[7px] py-px text-[11px] font-bold text-accent-ink">{n}</span>;
}
