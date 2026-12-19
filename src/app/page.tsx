import Link from "next/link";
import { and, count, desc, eq, gte, isNull, max, ne, type SQL } from "drizzle-orm";
import { Inbox, MailCheck, PenLine, Plus, Radar, Send } from "lucide-react";
import { db, companies, feedItems, leads, messages } from "@/db";
import { LeadCard } from "@/components/lead-card";
import { LeadList, LeadRow } from "@/components/status-select";
import { EmptyState, PageHeader } from "@/components/page-header";
import { CountUp } from "@/components/ui";
import { timeAgo } from "@/lib/format";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // the Run button's background job runs in this route

const VIEWS = {
  inbox: { label: "Inbox", hint: "New leads you haven't acted on" },
  active: { label: "Active", hint: "Everything not dismissed" },
  all: { label: "All", hint: "Including dismissed" },
} as const;
const SOURCES = { any: "All sources", FUNDING: "Funding", POST: "Hiring posts", MANUAL: "Manual" } as const;
const PAGE = 30;
const DAILY_CAP = Number(process.env.DAILY_SEND_CAP) || 15;

type View = keyof typeof VIEWS;
type Source = keyof typeof SOURCES;

function startOfDayIST(now = new Date()): Date {
  const offset = 330 * 60_000;
  const ist = new Date(now.getTime() + offset);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - offset);
}

function Stat({
  label,
  value,
  icon,
  href,
  tone,
  suffix,
}: {
  readonly label: string;
  readonly value: number;
  readonly icon: React.ReactNode;
  readonly href: string;
  readonly tone: string;
  readonly suffix?: string;
}) {
  return (
    <Link href={href} className="card card-hover group flex items-center gap-3.5 p-4">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ring-1 ring-inset ${tone}`}>{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs text-muted">{label}</span>
        <span className="text-xl font-semibold tracking-tight text-fg">
          <CountUp value={value} />
          {suffix && <span className="text-sm font-normal text-muted">{suffix}</span>}
        </span>
      </span>
    </Link>
  );
}

export default async function RadarPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ view?: string; source?: string; more?: string }>;
}) {
  const sp = await searchParams;
  const view: View = sp.view && sp.view in VIEWS ? (sp.view as View) : "inbox";
  const source: Source = sp.source && sp.source in SOURCES ? (sp.source as Source) : "any";
  const limit = Math.min(300, PAGE * Math.max(1, Number(sp.more) || 1));

  const where: SQL[] = [];
  if (view === "inbox") where.push(eq(leads.status, "NEW"));
  if (view === "active") where.push(ne(leads.status, "DEAD"));
  if (source !== "any") where.push(eq(leads.source, source));

  const dayAgo = new Date(Date.now() - 86_400_000);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [rows, [total], [today], [lastIngest], [drafts], [replies], [sent]] = await Promise.all([
    db
      .select({ lead: leads, company: companies })
      .from(leads)
      .innerJoin(companies, eq(leads.companyId, companies.id))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(leads.score), desc(leads.createdAt))
      .limit(limit),
    db.select({ n: count() }).from(leads).where(where.length ? and(...where) : undefined),
    db.select({ n: count() }).from(leads).where(gte(leads.createdAt, dayAgo)),
    db.select({ at: max(feedItems.createdAt) }).from(feedItems),
    db.select({ n: count() }).from(messages).where(and(eq(messages.direction, "OUT"), isNull(messages.sentAt))),
    db.select({ n: count() }).from(messages).where(and(eq(messages.direction, "IN"), gte(messages.createdAt, weekAgo))),
    db
      .select({ n: count() })
      .from(messages)
      .where(and(eq(messages.direction, "OUT"), gte(messages.sentAt, startOfDayIST()))),
  ]);

  const href = (v: View, s: Source) => {
    const q = new URLSearchParams();
    if (v !== "inbox") q.set("view", v);
    if (s !== "any") q.set("source", s);
    const qs = q.toString();
    return qs ? `/?${qs}` : "/";
  };
  const moreHref = (() => {
    const q = new URLSearchParams();
    if (view !== "inbox") q.set("view", view);
    if (source !== "any") q.set("source", source);
    q.set("more", String(Math.round(limit / PAGE) + 1));
    return `/?${q}`;
  })();

  return (
    <div>
      <PageHeader
        title="Radar"
        subtitle={
          <span className="flex items-start gap-2">
            <span className="relative mt-1.5 flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>
              Scanning · {today.n} new in the last 24h · funding feed checked {timeAgo(lastIngest?.at ?? null)}
            </span>
          </span>
        }
      />

      <div className="stagger mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="New today" value={today.n} href="/" icon={<Inbox className="h-5 w-5" />} tone="bg-sky-500/10 text-sky-600 ring-sky-500/20 dark:text-sky-300" />
        <Stat label="Drafts to review" value={drafts.n} href="/outreach" icon={<PenLine className="h-5 w-5" />} tone="bg-amber-500/10 text-amber-600 ring-amber-500/20 dark:text-amber-300" />
        <Stat label="Replies this week" value={replies.n} href="/outreach" icon={<MailCheck className="h-5 w-5" />} tone="bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-300" />
        <Stat label="Sent today" value={sent.n} suffix={` / ${DAILY_CAP}`} href="/outreach" icon={<Send className="h-5 w-5" />} tone="bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:text-violet-300" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-line bg-surface p-1 shadow-card">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link
              key={v}
              href={href(v, source)}
              title={VIEWS[v].hint}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-150 active:scale-95 ${
                view === v ? "bg-fg text-bg shadow-card" : "text-muted hover:text-fg"
              }`}
            >
              {VIEWS[v].label}
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(SOURCES) as Source[]).map((s) => (
            <Link
              key={s}
              href={href(view, s)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all duration-150 active:scale-95 ${
                source === s
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-fg"
              }`}
            >
              {SOURCES[s]}
            </Link>
          ))}
        </div>
        <span className="ml-auto text-xs text-muted tabular-nums">
          {Math.min(rows.length, total.n)} of {total.n}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Radar className="h-6 w-6" />}
          title={view === "inbox" ? "Inbox zero" : "Nothing here yet"}
          action={
            <Link href="/leads/new" className="btn-accent">
              <Plus className="h-4 w-4" /> Add a lead
            </Link>
          }
        >
          {view === "inbox"
            ? "You've handled every new lead. Fresh funding news arrives every 3 hours, and the Radar button on LinkedIn/X adds hiring posts."
            : "Funding leads arrive every 3 hours. You can also capture hiring posts from LinkedIn/X or add a lead by hand."}
        </EmptyState>
      ) : (
        <>
          <LeadList className="stagger grid gap-3">
            {rows.map(({ lead, company }) => (
              <LeadRow key={lead.id} id={lead.id}>
                <LeadCard lead={lead} company={company} />
              </LeadRow>
            ))}
          </LeadList>
          {rows.length < total.n && (
            <div className="mt-5 flex justify-center">
              <Link href={moreHref} scroll={false} className="btn-ghost">
                Show more ({total.n - rows.length} left)
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
