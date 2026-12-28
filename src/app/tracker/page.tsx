import Link from "next/link";
import { and, asc, desc, eq, gte, isNotNull, ne } from "drizzle-orm";
import { ArrowUpRight, CalendarClock, Download, Inbox, ListChecks, MailQuestion } from "lucide-react";
import { companies, db, leads, mailEvents } from "@/db";
import { EmptyState, PageHeader, Section } from "@/components/page-header";
import { StatusSelect } from "@/components/status-select";
import { QuickLink } from "@/components/ui";
import { gmailAccount, grantedScopes, SHEETS_SCOPE } from "@/lib/gmail";
import { STATUS_DOT, STATUS_LABEL, TRACK_STAGES, trackOf, type LeadStatus } from "@/lib/statuses";
import { timeAgo } from "@/lib/format";
import { getSheetState } from "@/tracking/sheet";
import { ReviewRow, ScanButton, SheetButton } from "./client";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Tracker" };

const VIEWS = { all: "All", MNC: "MNC", STARTUP: "Startups" } as const;
type View = keyof typeof VIEWS;

const KIND_LABEL: Record<string, string> = {
  APPLIED: "Application received",
  ONLINE_TEST: "Online test",
  INTERVIEW: "Interview",
  REJECTED: "Rejection",
  OFFER: "Offer",
};

const when = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const shortDay = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : "—");

/** An application counts once you've done something on it (startup leads still sitting in New are left out). */
function isApplication(l: { status: string; source: string; appliedAt: Date | null }) {
  return l.status !== "NEW" || l.source === "MNC" || Boolean(l.appliedAt);
}

export default async function TrackerPage({ searchParams }: { searchParams: Promise<{ view?: string; stage?: string }> }) {
  const sp = await searchParams;
  const view: View = sp.view && sp.view in VIEWS ? (sp.view as View) : "all";
  const stage = sp.stage as LeadStatus | undefined;

  const [all, upcoming, review, sheet, gmail, scopes] = await Promise.all([
    db
      .select({ lead: leads, company: companies.name })
      .from(leads)
      .innerJoin(companies, eq(leads.companyId, companies.id))
      .orderBy(desc(leads.updatedAt))
      .limit(500),
    db
      .select({ lead: leads, company: companies.name })
      .from(leads)
      .innerJoin(companies, eq(leads.companyId, companies.id))
      .where(and(isNotNull(leads.nextStepAt), gte(leads.nextStepAt, new Date(Date.now() - 6 * 3_600_000)), ne(leads.status, "DEAD")))
      .orderBy(asc(leads.nextStepAt))
      .limit(12),
    db.select().from(mailEvents).where(eq(mailEvents.status, "review")).orderBy(desc(mailEvents.receivedAt)).limit(20),
    getSheetState(),
    gmailAccount(),
    grantedScopes(),
  ]);

  const apps = all.filter(({ lead }) => isApplication(lead));
  const inView = apps.filter(({ lead }) => view === "all" || trackOf(lead.source) === view);
  const rows = stage ? inView.filter(({ lead }) => lead.status === stage) : inView;
  const stageCounts = new Map<LeadStatus, number>();
  for (const { lead } of inView) stageCounts.set(lead.status, (stageCounts.get(lead.status) ?? 0) + 1);
  const stageOrder = view === "STARTUP" ? TRACK_STAGES.STARTUP : TRACK_STAGES.MNC;
  const options = apps.map(({ lead, company }) => ({ id: lead.id, label: `${company} — ${lead.roleGuess ?? lead.title}`.slice(0, 80) }));
  const needsSheetsPermission = Boolean(gmail) && !scopes.includes(SHEETS_SCOPE);

  const href = (v: View, s?: string) => {
    const q = new URLSearchParams();
    if (v !== "all") q.set("view", v);
    if (s) q.set("stage", s);
    const qs = q.toString();
    return qs ? `/tracker?${qs}` : "/tracker";
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tracker"
        subtitle={
          gmail
            ? "Every application in one place. Radar reads your job emails every 10 minutes and moves each one along: applied, online test, interview, rejected or offer."
            : "Every application in one place. Connect Gmail on Profile and Radar will move them along from your job emails automatically."
        }
        actions={
          <>
            <ScanButton />
            <a href="/api/export" className="btn-ghost" download>
              <Download className="h-4 w-4" /> Excel
            </a>
            {needsSheetsPermission ? (
              <Link href="/profile" className="btn-accent">
                Reconnect Google for Sheets
              </Link>
            ) : (
              <SheetButton url={sheet?.url ?? null} />
            )}
          </>
        }
      />

      {sheet?.error && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">Google Sheet: {sheet.error}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Coming up" icon={<CalendarClock className="h-4 w-4" />}>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted">No tests or interviews scheduled. Dates from invite emails land here automatically; you can also set one on any application.</p>
          ) : (
            <ul className="space-y-2">
              {upcoming.map(({ lead, company }) => (
                <li key={lead.id}>
                  <QuickLink href={`/leads/${lead.id}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 transition-colors hover:bg-surface-2/60">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[lead.status]}`} />
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <span className="font-medium text-fg">{company}</span> <span className="text-muted">· {lead.nextStep ?? STATUS_LABEL[lead.status]}</span>
                    </span>
                    <span className="shrink-0 text-xs font-medium text-fg-2">{when(lead.nextStepAt!)}</span>
                  </QuickLink>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={review.length ? `Emails to check (${review.length})` : "Emails to check"} icon={<MailQuestion className="h-4 w-4" />}>
          {review.length === 0 ? (
            <p className="text-sm text-muted">Nothing to check. When Radar isn&apos;t sure which application an email belongs to, it asks here instead of guessing.</p>
          ) : (
            <ul className="space-y-3">
              {review.map((m) => {
                const guess = options.find((o) => m.company && o.label.toLowerCase().startsWith(m.company.toLowerCase()))?.id ?? null;
                return (
                  <li key={m.id} className="rounded-xl border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="chip-amber">{KIND_LABEL[m.kind] ?? m.kind}</span>
                      <span className="font-medium text-fg">{m.company ?? "Unknown company"}</span>
                      <span className="text-xs text-muted">{timeAgo(m.receivedAt)}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">{m.subject}</p>
                    {m.summary && <p className="mt-0.5 text-xs text-fg-2">{m.summary}</p>}
                    <div className="mt-2">
                      <ReviewRow id={m.id} options={options} guess={guess} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <ListChecks className="h-4 w-4 text-muted" />
          <h2 className="section-title">Applications</h2>
          <span className="chip-neutral">{rows.length}</span>
          <div className="ml-auto flex rounded-xl border border-line bg-surface p-0.5">
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link key={v} href={href(v)} className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all active:scale-95 ${view === v ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>
                {VIEWS[v]}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-2.5">
          <Link href={href(view)} className={`rounded-full border px-2.5 py-1 text-xs ${stage ? "border-line text-muted hover:text-fg" : "border-accent/40 bg-accent-soft text-accent"}`}>
            All stages
          </Link>
          {stageOrder
            .filter((s) => stageCounts.get(s))
            .map((s) => (
              <Link
                key={s}
                href={href(view, s)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${stage === s ? "border-accent/40 bg-accent-soft text-accent" : "border-line text-muted hover:text-fg"}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[s]}`} /> {STATUS_LABEL[s]} <span className="tabular-nums opacity-70">{stageCounts.get(s)}</span>
              </Link>
            ))}
        </div>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<Inbox className="h-6 w-6" />} title="No applications yet" action={<Link href="/jobs" className="btn-accent">Find jobs</Link>}>
              Save a job from the Jobs page, apply, and Radar tracks it from there. Applications you make anywhere else show up here too, from the
              confirmation email.
            </EmptyState>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2 font-medium">Company · role</th>
                  <th className="px-2 py-2 font-medium">Job ID</th>
                  <th className="px-2 py-2 font-medium">Stage</th>
                  <th className="px-2 py-2 font-medium">Applied</th>
                  <th className="px-2 py-2 font-medium">Next step</th>
                  <th className="px-4 py-2 text-right font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map(({ lead, company }) => (
                  <tr key={lead.id} className="transition-colors hover:bg-surface-2/50">
                    <td className="max-w-[280px] px-4 py-2.5">
                      <QuickLink href={`/leads/${lead.id}`} className="block truncate font-medium text-fg hover:underline">
                        {company}
                      </QuickLink>
                      <span className="flex items-center gap-1 truncate text-xs text-muted">
                        {lead.roleGuess ?? lead.title}
                        {lead.postUrl && (
                          <a href={lead.postUrl} target="_blank" rel="noreferrer" className="shrink-0 hover:text-fg" aria-label="Job posting">
                            <ArrowUpRight className="h-3 w-3" />
                          </a>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 font-mono text-xs text-fg-2">{lead.jobRef ?? "—"}</td>
                    <td className="px-2 py-2.5">
                      <StatusSelect leadId={lead.id} status={lead.status} track={trackOf(lead.source)} compact />
                    </td>
                    <td className="px-2 py-2.5 text-xs text-fg-2">{shortDay(lead.appliedAt)}</td>
                    <td className="px-2 py-2.5 text-xs text-fg-2">
                      {lead.nextStep ?? "—"}
                      {lead.nextStepAt && <span className="block text-muted">{when(lead.nextStepAt)}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-muted">{timeAgo(lead.lastActivityAt ?? lead.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
