"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "@/components/icons";

const ORDER = ["system", "light", "dark"] as const;
const LABEL: Record<(typeof ORDER)[number], string> = { system: "Theme: follow device", light: "Theme: light", dark: "Theme: dark" };

const subscribe = () => () => {};

/** Cycles system → light → dark. Rendered as a menu item inside the account menu. */
export function ThemeToggle() {
  const { theme = "system", setTheme, resolvedTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const current = (ORDER as readonly string[]).includes(theme) ? (theme as (typeof ORDER)[number]) : "system";
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-[13.5px] text-text hover:bg-inset"
    >
      {mounted && resolvedTheme === "dark" ? <Moon /> : <Sun />}
      <span className="flex-1">{mounted ? LABEL[current] : "Theme"}</span>
    </button>
  );
}
