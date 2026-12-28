import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, FileText, Globe, History, MessagesSquare, NotebookPen, PenLine, Sparkles } from "lucide-react";
import { desc, eq } from "drizzle-orm";
import { db, companies, contacts, events, leads, messages, resumes } from "@/db";
import { StatusSelect } from "@/components/status-select";
import { RunButton } from "@/components/run-button";
import { ContactsPanel, DraftCard } from "@/components/outreach";
import { DeleteLeadButton, NotesForm, TrackingForm } from "@/components/lead-actions";
import { ScoreRing } from "@/components/score-ring";
import { Section } from "@/components/page-header";
import { gmailAccount } from "@/lib/gmail";
import { SOURCE_LABEL, SOURCE_STYLE, STATUS_LABEL, timeAgo } from "@/lib/format";
import { STATUS_DOT, trackOf } from "@/lib/statuses";
import type { LeadStatus } from "@/lib/statuses";

export const dynamic = "force-dynamic";
// Easy Apply runs in the background after the Run action returns; give it room.
export const maxDuration = 300;

function describeEvent(type: string, meta: unknown): string {
  const m = (meta ?? {}) as Record<string, unknown>;
  switch (type) {
    case "CAPTURED":
      return m.feed ? `Captured from ${m.feed}` : "Added manually";
    case "SCORED":
      return `Scored ${m.score}${m.stage && m.stage !== "UNKNOWN" ? ` (stage: ${String(m.stage).toLowerCase().replace("_", " ")})` : ""}`;
    case "RESEARCHED":
      return `Researched${Array.isArray(m.people) && m.people.length ? ` — found ${m.people.length} people` : ""}`;
    case "EMAIL_FOUND":
      return `Email found for ${m.name} (${String(m.source).toLowerCase()}${m.verified ? ", verified" : ""})`;
    case "EMAIL_NOT_FOUND":
      return `No email found for ${m.name}`;
    case "DRAFTED":
      return `Drafted email to ${m.to}${m.gmail ? " (in Gmail)" : ""}`;
    case "SENT":
      return `Sent to ${m.to}`;
    case "REPLIED":
      return `Reply received${m.from ? ` from ${String(m.from).replace(/<.*>/, "").trim()}` : ""}`;
    case "FOLLOWUP_DRAFTED":
      return `Follow-up drafted for ${m.to}`;
    case "STATUS_CHANGED":
      return `Moved ${STATUS_LABEL[m.from as LeadStatus] ?? m.from} → ${STATUS_LABEL[m.to as LeadStatus] ?? m.to}`;
    default:
      return type.toLowerCase().replace(/_/g, " ");
  }
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const [row] = await db
    .select({ lead: leads, company: companies })
    .from(leads)
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .where(eq(leads.id, id));
  if (!row) notFound();
  const { lead, company } = row;

  const [timeline, msgs, people, resumeRows, gmail] = await Promise.all([
    db.select().from(events).where(eq(events.leadId, id)).orderBy(desc(events.at)),
    db.select().from(messages).where(eq(messages.leadId, id)).orderBy(desc(messages.createdAt)),
    db.select().from(contacts).where(eq(contacts.companyId, company.id)).orderBy(contacts.createdAt),
    db.select({ id: resumes.id, label: resumes.label }).from(resumes).orderBy(desc(resumes.isDefault)),
    gmailAccount(),
  ]);
  const byContact = new Map(people.map((c) => [c.id, c]));
  const drafts = msgs.filter((m) => !m.sentAt && m.direction === "OUT");
  const sent = msgs.filter((m) => m.sentAt);
  const hasReply = msgs.some((m) => m.direction === "IN");

  const facts: Array<[string, string | null]> = [
    ["Round", company.fundingRound],
    ["Amount", company.fundingAmount],
    ["Investors", company.investors],
    ["Sector", company.sector],
    ["Location", company.geo],
    ["Role", lead.roleGuess],
    ["Posted by", lead.postAuthor],
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <div>
          <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-fg">
            <ArrowLeft className="h-4 w-4" /> Radar
          </Link>
          <div className="mt-3 flex items-start gap-4">
            <ScoreRing score={lead.score} size={52} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-[28px]">{company.name}</h1>
                <span className={SOURCE_STYLE[lead.source]}>{SOURCE_LABEL[lead.source]}</span>
              </div>
              <p className="mt-1 text-fg-2">{lead.title}</p>
            </div>
          </div>
          {company.description && <p className="mt-3 text-sm text-muted">{company.description}</p>}
          {lead.scoreReason && (
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-accent-soft/60 px-3 py-2 text-sm text-fg-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              {lead.scoreReason}
            </p>
          )}
        </div>

        <section className="card p-5">
          <RunButton leadId={lead.id} runState={lead.runState} runStep={lead.runStep} runError={lead.runError} />
          {!gmail && (
            <p className="mt-3 text-xs text-muted">
              Gmail isn&apos;t connected, so drafts stay here.{" "}
              <Link href="/profile" className="text-accent underline-offset-2 hover:underline">
                Connect it
              </Link>{" "}
              to get them in your Gmail drafts and send from here.
            </p>
          )}
        </section>

        <Section title="Research brief" icon={<FileText className="h-4 w-4" />}>
          <p className="text-sm leading-relaxed whitespace-pre-line text-fg-2">
            {lead.brief ?? <span className="text-muted">Not researched yet. Run Easy Apply to fill this in.</span>}
          </p>
        </Section>

        <ContactsPanel
          leadId={lead.id}
          contacts={people.map((c) => ({
            id: c.id,
            name: c.name,
            title: c.title,
            email: c.email,
            emailSource: c.emailSource,
            emailVerified: c.emailVerified,
            foundVia: c.foundVia,
            hasDraft: msgs.some((m) => m.contactId === c.id),
          }))}
        />

        {drafts.length > 0 && (
          <section className="space-y-3">
            <h2 className="section-title flex items-center gap-2">
              <PenLine className="h-4 w-4 text-muted" /> Drafts to review <span className="chip-amber">{drafts.length}</span>
            </h2>
            {drafts.map((m) => {
              const c = m.contactId ? byContact.get(m.contactId) : undefined;
              return (
                <DraftCard
                  key={m.id}
                  d={{
                    id: m.id,
                    to: c?.email ?? "",
                    toName: c?.name ?? "contact",
                    subject: m.subject,
                    body: m.body,
                    resumeId: m.resumeId,
                    inGmail: Boolean(m.gmailDraftId),
                    guessed: c?.emailSource === "PATTERN",
                    followUp: m.isFollowUp,
                  }}
                  resumes={resumeRows}
                  gmailConnected={Boolean(gmail)}
                />
              );
            })}
          </section>
        )}

        {sent.length > 0 && (
          <Section title={hasReply ? "Conversation" : "Sent"} icon={<MessagesSquare className="h-4 w-4" />}>
            <ul className="space-y-3">
              {sent.map((m) => {
                const who = m.contactId ? byContact.get(m.contactId)?.name ?? "contact" : "contact";
                const inbound = m.direction === "IN";
                return (
                  <li
                    key={m.id}
                    className={`rounded-xl border p-3 text-sm ${inbound ? "border-emerald-500/25 bg-emerald-500/5" : "border-line bg-surface-2/50"}`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {inbound && <span className="chip-green">Reply</span>}
                      {m.isFollowUp && <span className="chip-amber">Follow-up</span>}
                      <span className="font-medium text-fg">{m.subject}</span>
                      <span className="text-xs text-muted">
                        {inbound ? `from ${who}` : `to ${who}`} · {timeAgo(m.sentAt)}
                      </span>
                    </div>
                    {inbound && <p className="mt-1.5 text-fg-2">{m.body}</p>}
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section title="Notes" icon={<NotebookPen className="h-4 w-4" />}>
          <NotesForm leadId={lead.id} notes={lead.notes ?? ""} />
        </Section>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-8 lg:self-start">
        <section className="card space-y-4 p-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-fg-2">Status</span>
            <StatusSelect leadId={lead.id} status={lead.status} track={trackOf(lead.source)} />
          </div>
          <TrackingForm
            leadId={lead.id}
            jobRef={lead.jobRef ?? ""}
            nextStep={lead.nextStep ?? ""}
            nextStepAt={lead.nextStepAt ? new Date(lead.nextStepAt.getTime() + 330 * 60_000).toISOString().slice(0, 16) : ""}
            appliedAt={lead.appliedAt ? lead.appliedAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) : null}
          />
          {facts.some(([, v]) => v) && (
            <dl className="space-y-2 border-t border-line pt-4 text-sm">
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex gap-3">
                    <dt className="w-20 shrink-0 text-muted">{k}</dt>
                    <dd className="min-w-0 text-fg-2">{v}</dd>
                  </div>
                ))}
            </dl>
          )}
          {(lead.postUrl || company.domain) && (
            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              {lead.postUrl && (
                <a href={lead.postUrl} target="_blank" rel="noreferrer" className="btn-ghost btn-sm h-8">
                  Source post <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
              {company.domain && (
                <a href={`https://${company.domain}`} target="_blank" rel="noreferrer" className="btn-ghost btn-sm h-8">
                  <Globe className="h-3.5 w-3.5" /> {company.domain}
                </a>
              )}
            </div>
          )}
        </section>

        <Section title="Timeline" icon={<History className="h-4 w-4" />}>
          <ol className="relative space-y-3 before:absolute before:top-1.5 before:bottom-1.5 before:left-[3px] before:w-px before:bg-line">
            {timeline.map((e, i) => (
              <li key={e.id} className="relative flex gap-3 pl-0 text-sm">
                <span
                  className={`relative mt-1.5 h-[7px] w-[7px] shrink-0 rounded-full ring-4 ring-surface ${
                    i === 0 ? "bg-accent" : e.type === "STATUS_CHANGED" && (e.meta as { to?: string })?.to ? STATUS_DOT[(e.meta as { to: LeadStatus }).to] ?? "bg-line-strong" : "bg-line-strong"
                  }`}
                />
                <span className="flex-1 text-fg-2">{describeEvent(e.type, e.meta)}</span>
                <span className="shrink-0 text-xs text-muted">{timeAgo(e.at)}</span>
              </li>
            ))}
          </ol>
        </Section>

        <DeleteLeadButton leadId={lead.id} company={company.name} />
      </aside>
    </div>
  );
}
