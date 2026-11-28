import type { Metadata } from "next";
import { Coin } from "@/components/icons";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in · Bazaar Flip" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-screen p-5">
      <div className="flex flex-1 flex-wrap overflow-hidden rounded-[28px] border border-card-border bg-surface">
        <section className="hero flex min-w-0 flex-[1.15_1_520px] flex-col justify-between gap-8 px-10 py-8 text-white">
          <span className="flex items-center gap-2.5 text-[17px] font-semibold">
            <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-ink">
              <Coin className="size-[18px]" />
            </span>
            Bazaar Flip
          </span>
          <div className="flex max-w-[560px] flex-col gap-[18px]">
            <h1 className="text-[52px] font-light leading-[1.05] tracking-tight">
              Know what every flip <span className="font-bold italic">really</span> made you.
            </h1>
            <p className="text-base leading-relaxed text-white/85">
              Your Torn trades sync on their own, every sale is matched to the buy it came from, and your unsold stock is valued at
              today&apos;s prices.
            </p>
          </div>
          <p className="text-xs text-white/70">Bazaar Flip is a fan-made tool and isn&apos;t affiliated with Torn.</p>
        </section>

        <section className="flex min-w-0 flex-[1_1_440px] flex-col items-center justify-center px-8 py-10">
          <div className="flex w-full max-w-[400px] flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="self-start rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-accent-ink">Invite only</span>
              <h2 className="text-[34px] font-medium tracking-tight">Sign in</h2>
              <p className="text-[15px] leading-normal text-muted">We&apos;ll email you a link. No password to remember.</p>
            </div>
            {error && (
              <p role="alert" className="rounded-[14px] bg-loss-tint px-4 py-3 text-[13.5px] text-loss">
                That sign-in link didn&apos;t work or has expired. Request a new one.
              </p>
            )}
            <SignInForm />
            <div className="flex flex-col gap-1.5 rounded-2xl bg-card px-4 py-3.5">
              <span className="font-semibold">Got an invite?</span>
              <span className="text-[13px] leading-normal text-muted">
                Open the link your friend sent. You get your own private ledger; the friend who invited you can&apos;t see it.
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
