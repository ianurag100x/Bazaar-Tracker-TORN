import { Download } from "@/components/icons";
import { Hero } from "@/components/shell/Hero";
import { btn, Card, CardHeader } from "@/components/ui";
import { getLedger } from "@/lib/data/ledger";
import { formatTct } from "@/lib/domain/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { InviteForm, ProfileForm, ThemeSelect } from "./SettingsForms";

async function members(): Promise<{ email: string | null; role: string; created_at: string }[] | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.from("profiles").select("email, role, created_at").order("created_at");
    return data ?? [];
  } catch {
    return null; // service key not configured
  }
}

export default async function SettingsPage() {
  const { profile, user } = await getLedger();
  const isOwner = profile.role === "owner";
  const people = isOwner ? await members() : null;

  return (
    <>
      <Hero active="overview" title="Settings" subtitle={`Signed in as ${user.email ?? "you"} · ${isOwner ? "owner" : "member"}`} />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <div className="flex flex-wrap items-start gap-3.5">
          <Card label="Profile and tracking" className="flex-[1.4_1_480px]">
            <CardHeader title="Profile & tracking" />
            <ProfileForm
              displayName={profile.display_name ?? ""}
              tornName={profile.torn_name ?? ""}
              taxPct={Math.round(profile.tax_rate * 1e8) / 1e6}
              monthlyGoal={profile.monthly_goal}
            />
          </Card>
          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3.5">
            <Card label="Theme">
              <CardHeader title="Theme" subtitle="Saved in this browser." />
              <ThemeSelect />
            </Card>
            <Card label="Export">
              <CardHeader title="Export your data" subtitle="Your rows only. The JSON backup includes trades, income, categories and the watchlist." />
              <div className="flex flex-wrap gap-2">
                <a href="/api/export/trades.csv" className={btn("outline", "sm")}>
                  <Download className="size-3.5" /> Trades CSV
                </a>
                <a href="/api/export/income.csv" className={btn("outline", "sm")}>
                  <Download className="size-3.5" /> Income CSV
                </a>
                <a href="/api/export/backup.json" className={btn("outline", "sm")}>
                  <Download className="size-3.5" /> JSON backup
                </a>
              </div>
            </Card>
          </div>
        </div>

        <section id="invite" aria-label="Friends" className="flex flex-col gap-3 rounded-[22px] border border-card-border bg-card p-5">
          <CardHeader title="Friends" subtitle="Each person you invite gets their own private ledger. Nobody can see anyone else's trades." />
          {isOwner ? (
            <>
              <InviteForm />
              {people === null ? (
                <p className="text-[13px] text-warn">Add SUPABASE_SECRET_KEY (sb_secret_…) to send invites and list members.</p>
              ) : (
                <div className="flex flex-col">
                  {people.map((p) => (
                    <div key={`${p.email}-${p.created_at}`} className="flex items-center gap-3 border-t border-line py-2.5 text-[13.5px]">
                      <span className="flex-1">{p.email}</span>
                      <span className="rounded-full bg-inset px-2.5 py-[3px] text-[12px] text-muted">{p.role}</span>
                      <span className="text-[12px] text-faint">joined {formatTct(p.created_at, "short")}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="text-[13.5px] text-muted">Only the owner can invite people.</p>
          )}
        </section>
      </main>
    </>
  );
}
