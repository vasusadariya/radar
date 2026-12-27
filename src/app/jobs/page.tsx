import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { AlertTriangle, ArrowUpRight, Bell, Briefcase, Building2, CheckCircle2, Radar } from "lucide-react";
import { db, employers, jobPostings } from "@/db";
import { EmptyState, PageHeader, Section } from "@/components/page-header";
import { ALL_CITIES, ROLE_FAMILIES } from "@/jobs/classify";
import { getAlertSettings, getPushSubs, getTelegramChat, matches } from "@/jobs/alerts";
import { telegramConfigured } from "@/jobs/notify";
import { timeAgo } from "@/lib/format";
import {
  AddEmployerForm,
  AlertSettingsForm,
  CheckNowButton,
  EmployerControls,
  JobActions,
  PushToggle,
  TelegramControls,
  TestAlertButton,
} from "./client";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // "Check now" runs the watcher here
export const metadata = { title: "Jobs" };

const TABS = { matches: "Matches", all: "All new jobs", companies: "Companies", alerts: "Alerts" } as const;
type Tab = keyof typeof TABS;

const LEVEL: Record<string, { label: string; cls: string }> = {
  INTERN_6M: { label: "6-month intern", cls: "chip-violet" },
  INTERN: { label: "Internship", cls: "chip-violet" },
  FRESHER: { label: "Fresher", cls: "chip-green" },
  UNKNOWN: { label: "Level unclear", cls: "chip-neutral" },
  EXPERIENCED: { label: "Experienced", cls: "chip-neutral" },
};
const ATS_LABEL: Record<string, string> = { WORKDAY: "Workday", ORACLE: "Oracle", EIGHTFOLD: "Eightfold" };

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ tab?: string; job?: string }> }) {
  const sp = await searchParams;
  const tab: Tab = sp.tab && sp.tab in TABS ? (sp.tab as Tab) : "matches";
  const [alerts, emps, rows] = await Promise.all([
    getAlertSettings(),
    db.select().from(employers).orderBy(asc(employers.name)),
    db
      .select({ job: jobPostings, employer: employers.name })
      .from(jobPostings)
      .innerJoin(employers, eq(jobPostings.employerId, employers.id))
      .where(eq(jobPostings.fromBaseline, false))
      .orderBy(desc(jobPostings.firstSeenAt))
      .limit(300),
  ]);

  const matched = rows.filter(({ job }) => !job.dismissed && matches(job, alerts));
  const list = tab === "matches" ? matched : rows;
  const failing = emps.filter((e) => e.enabled && e.lastError);
  const watching = emps.filter((e) => e.enabled).length;
  const lastCheck = emps.reduce<Date | null>((m, e) => (e.lastCheckedAt && (!m || e.lastCheckedAt > m) ? e.lastCheckedAt : m), null);

  return (
    <div>
      <PageHeader
        title="MNC jobs"
        subtitle={
          <span className="flex items-start gap-2">
            <span className="relative mt-1.5 flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>
              Watching {watching} companies&apos; careers sites for fresher roles in your cities · last check {timeAgo(lastCheck)}
              {failing.length > 0 && <span className="text-amber-600 dark:text-amber-400"> · {failing.length} need attention</span>}
            </span>
          </span>
        }
        actions={<CheckNowButton />}
      />

      <div className="mb-5 flex w-fit rounded-xl border border-line bg-surface p-1 shadow-card">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link
            key={t}
            href={t === "matches" ? "/jobs" : `/jobs?tab=${t}`}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all active:scale-95 ${tab === t ? "bg-fg text-bg shadow-card" : "text-muted hover:text-fg"}`}
          >
            {TABS[t]}
            {t === "matches" && matched.length > 0 && <span className="ml-1.5 tabular-nums opacity-70">{matched.length}</span>}
          </Link>
        ))}
      </div>

      {(tab === "matches" || tab === "all") &&
        (list.length === 0 ? (
          <EmptyState
            icon={<Radar className="h-6 w-6" />}
            title={tab === "matches" ? "No matching jobs yet" : "No new jobs yet"}
            action={<CheckNowButton />}
          >
            Radar remembers every job already open the first time it checks a company, then alerts you only for jobs posted after that. New
            fresher roles in your cities will show up here, and on your phone.
          </EmptyState>
        ) : (
          <div className="stagger grid gap-3">
            {list.map(({ job, employer }) => {
              const lvl = LEVEL[job.level] ?? LEVEL.UNKNOWN;
              const highlight = sp.job === job.id;
              return (
                <article key={job.id} className={`card card-hover p-4 sm:p-5 ${highlight ? "ring-2 ring-accent/60" : ""} ${job.dismissed ? "opacity-60" : ""}`}>
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-sm font-semibold text-fg ring-1 ring-line">
                      {employer.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-fg">{employer}</span>
                        <span className={lvl.cls}>{lvl.label}</span>
                        {job.experienceMin === 0 && <span className="chip-green">0 yrs</span>}
                        {job.roleFamily && <span className="chip-neutral">{job.roleFamily}</span>}
                        <span className="text-xs text-muted">found {timeAgo(job.firstSeenAt)}</span>
                      </div>
                      <p className="mt-0.5 text-[15px] text-fg-2">{job.title}</p>
                      <p className="mt-1 text-xs text-muted">
                        {job.location ?? "India"} · Job ID {job.externalId}
                        {job.classifyReason ? ` · ${job.classifyReason}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                    <a href={job.url} target="_blank" rel="noreferrer" className="btn-accent btn-sm h-8">
                      Apply <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <JobActions jobId={job.id} saved={Boolean(job.savedLeadId)} dismissed={job.dismissed} />
                    {job.savedLeadId && (
                      <Link href={`/leads/${job.savedLeadId}`} className="btn-quiet btn-sm h-8">
                        Open lead
                      </Link>
                    )}
                    {job.notifiedAt && (
                      <span className="ml-auto flex items-center gap-1 text-xs text-muted">
                        <Bell className="h-3.5 w-3.5" /> alerted {timeAgo(job.notifiedAt)}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ))}

      {tab === "companies" && (
        <Section title={`Watched companies (${emps.length})`} icon={<Building2 className="h-4 w-4" />}>
          <AddEmployerForm />
          <ul className="mt-3 divide-y divide-line">
            {emps.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-fg">{e.name}</span>
                    <span className="chip-neutral">{ATS_LABEL[e.ats] ?? e.ats}</span>
                    <HealthChip e={e} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {e.lastError ? e.lastError : `checked ${timeAgo(e.lastCheckedAt)}`}
                    {e.careersUrl && (
                      <>
                        {" · "}
                        <a href={e.careersUrl} target="_blank" rel="noreferrer" className="hover:text-fg hover:underline">
                          careers site
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <EmployerControls id={e.id} enabled={e.enabled} name={e.name} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tab === "alerts" && <AlertsTab alerts={alerts} />}
    </div>
  );
}

function deviceText(n: number): string {
  if (n === 0) return "Not on for any device yet.";
  return n === 1 ? "On for 1 device." : `On for ${n} devices.`;
}

function HealthChip({ e }: { e: { enabled: boolean; lastError: string | null; lastOkAt: Date | null; openJobs: number | null } }) {
  if (!e.enabled) return <span className="chip-neutral">Paused</span>;
  if (e.lastError)
    return (
      <span className="chip-amber">
        <AlertTriangle className="h-3 w-3" /> Failing
      </span>
    );
  if (!e.lastOkAt) return <span className="chip-neutral">Not checked yet</span>;
  return (
    <span className="chip-green">
      <CheckCircle2 className="h-3 w-3" /> {e.openJobs ?? "?"} India jobs
    </span>
  );
}

async function AlertsTab({ alerts }: { alerts: Awaited<ReturnType<typeof getAlertSettings>> }) {
  const [chat, subs] = await Promise.all([getTelegramChat(), getPushSubs()]);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <Section title="What to alert on" icon={<Briefcase className="h-4 w-4" />}>
        <AlertSettingsForm
          cities={alerts.cities}
          allCities={ALL_CITIES}
          levels={alerts.levels}
          roles={alerts.roles}
          allRoles={ROLE_FAMILIES}
          quietStart={alerts.quietStart}
          quietEnd={alerts.quietEnd}
          telegram={alerts.telegram}
          push={alerts.push}
        />
      </Section>
      <div className="space-y-4">
        <Section title="Telegram" icon={<Bell className="h-4 w-4" />}>
          <TelegramControls connected={Boolean(chat)} name={chat?.name} configured={telegramConfigured()} />
        </Section>
        <Section title="Phone & laptop notifications" icon={<Bell className="h-4 w-4" />}>
          <p className="mb-3 text-sm text-muted">
            {deviceText(subs.length)} Turn it on from each phone or laptop you use.
          </p>
          <PushToggle vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} />
        </Section>
        <TestAlertButton />
      </div>
    </div>
  );
}
