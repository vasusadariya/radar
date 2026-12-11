import Link from "next/link";
import { Clock, Inbox, MailCheck, Reply } from "lucide-react";
import { EmptyState, PageHeader, Section } from "@/components/page-header";
import { QuickLink } from "@/components/ui";
import { after } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, companies, contacts, leads, messages } from "@/db";
import { timeAgo } from "@/lib/format";
import { CheckRepliesButton } from "@/components/check-replies";
import { FOLLOW_UP_DAYS, lastReplyCheck } from "@/pipeline/replies";
import { runReplyCheck } from "@/pipeline/reply-check";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function OutreachPage() {
  // Opening this page checks Gmail for replies in the background (at most every 20 minutes).
  after(() => runReplyCheck().catch((err) => console.error("reply check failed", err)));
  const lastCheck = await lastReplyCheck();
  const rows = await db
    .select({
      id: messages.id,
      subject: messages.subject,
      sentAt: messages.sentAt,
      createdAt: messages.createdAt,
      direction: messages.direction,
      isFollowUp: messages.isFollowUp,
      leadId: leads.id,
      body: messages.body,
      leadStatus: leads.status,
      company: companies.name,
      contact: contacts.name,
      email: contacts.email,
    })
    .from(messages)
    .innerJoin(leads, eq(messages.leadId, leads.id))
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .leftJoin(contacts, eq(messages.contactId, contacts.id))
    .orderBy(desc(messages.createdAt))
    .limit(300);

  const replies = rows.filter((r) => r.direction === "IN").slice(0, 10);
  const followUps = rows.filter((r) => r.isFollowUp && !r.sentAt);

  const statusChip = (r: (typeof rows)[number]) =>
    r.direction === "IN" ? (
      <span className="chip-green">Reply</span>
    ) : r.sentAt ? (
      <span className="chip-sky">Sent</span>
    ) : (
      <span className="chip-amber">Draft</span>
    );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Outreach"
        subtitle={
          <>
            Every email drafted or sent, and who replied. Gmail is checked when you open this page (every 20 min at most) and daily
            {lastCheck ? ` · last checked ${timeAgo(lastCheck)}` : ""}.
          </>
        }
        actions={<CheckRepliesButton />}
      />

      {replies.length > 0 && (
        <Section title="Replies" icon={<Reply className="h-4 w-4" />} className="border-emerald-500/30">
          <ul className="stagger space-y-2">
            {replies.map((r) => (
              <li key={r.id}>
                <QuickLink href={`/leads/${r.leadId}`} className="block rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 transition-colors hover:border-emerald-500/40">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-fg">{r.company}</span>
                    <span className="text-muted">· {r.contact ?? "contact"} · {timeAgo(r.sentAt)}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-fg-2">{r.body}</p>
                </QuickLink>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {followUps.length > 0 && (
        <Section title={`Follow-ups to review (${followUps.length})`} icon={<Clock className="h-4 w-4" />}>
          <p className="mb-2 text-sm text-muted">
            No reply after {FOLLOW_UP_DAYS} days, so a short follow-up is waiting in the same Gmail thread.
          </p>
          <div className="flex flex-wrap gap-2">
            {followUps.map((r) => (
              <QuickLink key={r.id} href={`/leads/${r.leadId}`} className="btn-ghost btn-sm h-8">
                {r.company} <span className="text-muted">→ {r.contact ?? "contact"}</span>
              </QuickLink>
            ))}
          </div>
        </Section>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={<Inbox className="h-6 w-6" />} title="No emails yet" action={<Link href="/" className="btn-accent">Go to Radar</Link>}>
          Run Easy Apply on a lead: it drafts each email with your resume attached, you review and send, and replies plus
          3-day follow-ups show up here.
        </EmptyState>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-5 py-3">
            <MailCheck className="h-4 w-4 text-muted" />
            <h2 className="section-title">All emails</h2>
            <span className="chip-neutral">{rows.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <QuickLink
                  href={`/leads/${r.leadId}`}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3 transition-colors hover:bg-surface-2/60 sm:grid-cols-[180px_1fr_auto_90px]"
                >
                  <span className="truncate font-medium text-fg">{r.company}</span>
                  <span className="order-3 col-span-2 truncate text-sm text-muted sm:order-none sm:col-span-1">
                    {r.isFollowUp && <span className="chip-amber mr-1.5">Follow-up</span>}
                    <span className="text-fg-2">{r.subject}</span> · {r.contact ?? r.email ?? "—"}
                  </span>
                  <span className="justify-self-end">{statusChip(r)}</span>
                  <span className="hidden text-right text-xs text-muted sm:block">{timeAgo(r.sentAt ?? r.createdAt)}</span>
                </QuickLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
