import { StatusPill, type PillTone } from "./ui";

/** Two-letter avatar for an item or person. */
export function Initials({ name, round }: { name: string; round?: boolean }) {
  const ini = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return <span className={`flex size-8 shrink-0 items-center justify-center bg-inset text-[12px] font-semibold text-muted ${round ? "rounded-full" : "rounded-[9px]"}`}>{ini}</span>;
}

export function SignalPill({ status }: { status: "sell" | "buy" | "watching" | "no-price" }) {
  const map: Record<typeof status, [PillTone, string]> = {
    sell: ["sell", "Sell window"],
    buy: ["buy", "Buy window"],
    watching: ["hold", "Watching"],
    "no-price": ["hold", "No price yet"],
  };
  const [tone, text] = map[status];
  return <StatusPill tone={tone}>{text}</StatusPill>;
}
