import type { ReactNode } from "react";

/** Rounded app frame shared by every signed-in page; each page renders its own <Hero>. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen p-5">
      <div className="mx-auto max-w-[1400px] overflow-hidden rounded-[28px] border border-card-border bg-surface">{children}</div>
    </div>
  );
}
