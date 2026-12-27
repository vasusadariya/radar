import { count, gte, sql } from "drizzle-orm";
import { db, events, leads } from "@/db";
import { LEAD_STATUSES, STATUS_LABEL, type LeadStatus } from "@/lib/statuses";
import { SOURCE_LABEL } from "@/lib/format";
import { STATUS_DOT } from "@/lib/statuses";
import { PageHeader, Section } from "@/components/page-header";
import { CountUp } from "@/components/ui";
import { Activity, BarChart3, GitBranch } from "lucide-react";

export const dynamic = "force-dynamic";

const CONTACTED: LeadStatus[] = ["SENT", "REPLIED", "INTERVIEW", "OFFER"];
const RESPONDED: LeadStatus[] = ["REPLIED", "INTERVIEW", "OFFER"];

/** Share of all leads in a stage, with a sliver shown for small non-zero counts. */
function barWidth(n: number, total: number): number {
  if (!total || !n) return 0;
  return Math.max(1.5, (n / total) * 100);
}

export default async function StatsPage() {
  const since = new Date(Date.now() - 13 * 86_400_000);
  since.setHours(0, 0, 0, 0);

  const [bySourceStatus, perDay, statusMoves] = await Promise.all([
    db
      .select({ source: leads.source, status: leads.status, n: count() })
      .from(leads)
      .groupBy(leads.source, leads.status),
    db
      .select({ day: sql<string>`to_char(${leads.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`, n: count() })
      .from(leads)
      .where(gte(leads.createdAt, since))
      .groupBy(sql`1`),
    db.select({ n: count() }).from(events).where(gte(events.at, since)),
  ]);

  const total = bySourceStatus.reduce((a, r) => a + r.n, 0);
  const byStatus = Object.fromEntries(LEAD_STATUSES.map((s) => [s, 0])) as Record<LeadStatus, number>;
  for (const r of bySourceStatus) byStatus[r.status] += r.n;

  const sources = (["FUNDING", "POST", "MNC", "MANUAL"] as const).map((src) => {
    const rows = bySourceStatus.filter((r) => r.source === src);
    const sum = (set: LeadStatus[]) => rows.filter((r) => set.includes(r.status)).reduce((a, r) => a + r.n, 0);
    const contacted = sum(CONTACTED);
    const responded = sum(RESPONDED);
    return {
      src,
      total: rows.reduce((a, r) => a + r.n, 0),
      contacted,
      responded,
      rate: contacted ? Math.round((responded / contacted) * 100) : null,
    };
  });

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(since.getTime() + i * 86_400_000);
    const key = d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    return { key, label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), n: perDay.find((p) => p.day === key)?.n ?? 0 };
  });
  const peak = Math.max(1, ...days.map((d) => d.n));

  const SRC_TONE = {
    FUNDING: "from-violet-500/15 text-violet-600 dark:text-violet-300",
    POST: "from-sky-500/15 text-sky-600 dark:text-sky-300",
    MNC: "from-emerald-500/15 text-emerald-600 dark:text-emerald-300",
    MANUAL: "from-zinc-500/15 text-fg-2",
  } as const;

  return (
    <div className="space-y-5">
      <PageHeader title="Stats" subtitle={`${total} leads tracked · ${statusMoves[0].n} pipeline events in the last 14 days`} />

      <Section title="Which channel converts" icon={<Activity className="h-4 w-4" />}>
        <p className="-mt-1 mb-4 text-sm text-muted">Reply rate = replied, interviewing or offer ÷ contacted.</p>
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {sources.map((s) => (
            <div key={s.src} className={`rounded-2xl border border-line bg-gradient-to-br to-transparent p-4 ${SRC_TONE[s.src]}`}>
              <p className="text-sm font-medium">{SOURCE_LABEL[s.src]}</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-fg">
                {s.rate === null ? "—" : (
                  <>
                    <CountUp value={s.rate} />%
                  </>
                )}
              </p>
              <p className="mt-1 text-xs text-muted">
                {s.responded} replied of {s.contacted} contacted · {s.total} leads
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="New leads per day" icon={<BarChart3 className="h-4 w-4" />}>
        <div className="mt-2 flex h-44 items-end gap-1.5">
          {days.map((d, i) => (
            <div key={d.key} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5" title={`${d.label}: ${d.n}`}>
              <span className="text-[10px] font-medium tabular-nums text-muted opacity-0 transition-opacity group-hover:opacity-100">{d.n}</span>
              <div
                className="w-full origin-bottom rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 transition-[filter] group-hover:brightness-110 dark:from-emerald-500 dark:to-emerald-300"
                style={{
                  height: `${Math.max(d.n ? 4 : 2, (d.n / peak) * 120)}px`,
                  opacity: d.n ? 1 : 0.25,
                  animation: `grow-y 0.7s cubic-bezier(0.2,0.8,0.2,1) ${i * 35}ms both`,
                }}
              />
              <span className="text-[10px] text-muted">{d.label.split(" ")[0]}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Pipeline" icon={<GitBranch className="h-4 w-4" />}>
        <div className="space-y-2.5">
          {LEAD_STATUSES.map((s, i) => (
            <div key={s} className="flex items-center gap-3 text-sm">
              <span className="flex w-32 shrink-0 items-center gap-2 text-fg-2">
                <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} />
                {STATUS_LABEL[s]}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
                <div
                  className={`h-2 origin-left rounded-full ${STATUS_DOT[s]}`}
                  style={{
                    width: `${barWidth(byStatus[s], total)}%`,
                    animation: `grow-x 0.8s cubic-bezier(0.2,0.8,0.2,1) ${i * 40}ms both`,
                  }}
                />
              </div>
              <span className="w-10 text-right tabular-nums text-fg-2">{byStatus[s]}</span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
