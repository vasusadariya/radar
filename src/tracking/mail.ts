import { and, desc, eq, ilike, ne, or } from "drizzle-orm";
import { z } from "zod";
import { companies, db, employers, events, leads, mailEvents } from "@/db";
import { getMessage, searchMessages, type FullMessage } from "@/lib/gmail";
import { llmJson } from "@/lib/llm";
import { htmlToText } from "@/jobs/readers";
import { STAGE_RANK, type LeadStatus } from "@/lib/statuses";

/**
 * Reads job-related emails from your Gmail (the connection Radar already has for
 * reply tracking) and moves applications along: "thank you for applying" → Applied,
 * a HackerRank invite → Online test (with deadline), interview invites → Interview,
 * rejections → Rejected, offers → Offer. Anything unclear goes to "Needs review".
 */

import { KIND_TO_STATUS, MAIL_KINDS, type MailKind } from "./mail-rules";

export { KIND_TO_STATUS, MAIL_KINDS, mailQuery, type MailKind } from "./mail-rules";
import { mailQuery } from "./mail-rules";

const Classified = z.object({
  jobRelated: z.boolean(),
  kind: z.enum(MAIL_KINDS),
  company: z.string().nullable(),
  jobTitle: z.string().nullable(),
  jobRef: z.string().nullable(),
  eventAt: z.string().nullable(),
  summary: z.string(),
  confidence: z.number().min(0).max(100),
});
export type Classified = z.infer<typeof Classified>;

export type LlmFn = (prompt: string, schema: typeof Classified) => Promise<Classified>;

export function mailText(m: FullMessage): string {
  const body = m.text.trim() || htmlToText(m.html);
  return body.replace(/\n{3,}/g, "\n\n").slice(0, 5000);
}

export async function classifyMail(m: FullMessage, llm: LlmFn): Promise<Classified> {
  const today = new Date().toISOString().slice(0, 10);
  return llm(
    `You sort a job seeker's emails. Today is ${today} (India time, UTC+05:30).\n` +
      `Decide what this email means for a job application:\n` +
      `- APPLIED: confirms an application was received/submitted\n` +
      `- ONLINE_TEST: invites them to an online assessment/coding test (give the deadline in eventAt if stated)\n` +
      `- INTERVIEW: invites to or schedules an interview (give the date/time in eventAt if stated)\n` +
      `- REJECTED: says they are not moving forward\n` +
      `- OFFER: makes or confirms an offer\n` +
      `- OTHER: anything else (newsletters, job alerts, marketing, recruiters pitching unrelated roles)\n` +
      `jobRelated=false for marketing, job-board digests ("10 new jobs for you"), or anything not about one of their applications.\n` +
      `company = the hiring company (not the ATS/test platform, e.g. "Visa", not "Workday" or "HackerRank"). jobRef = the job/requisition ID if shown.\n` +
      `eventAt = ISO 8601 with timezone, or null. summary = under 15 words. confidence 0-100.\n\n` +
      `From: ${m.from}\nSubject: ${m.subject}\n\n${mailText(m)}`,
    Classified,
  );
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Finds the application an email is about: same company, preferring a matching job ID or title. */
export async function findLead(c: Pick<Classified, "company" | "jobRef" | "jobTitle">) {
  if (!c.company) return null;
  const key = norm(c.company).split(" ")[0];
  if (!key || key.length < 2) return null;
  const rows = await db
    .select({ lead: leads, company: companies })
    .from(leads)
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .where(and(ilike(companies.name, `%${key}%`), ne(leads.status, "DEAD")))
    .orderBy(desc(leads.updatedAt))
    .limit(20);
  if (!rows.length) return null;
  const ref = c.jobRef?.toLowerCase();
  const title = c.jobTitle ? norm(c.jobTitle) : "";
  return (
    (ref && rows.find((r) => r.lead.jobRef?.toLowerCase() === ref || r.lead.title.toLowerCase().includes(ref))) ||
    (title && rows.find((r) => norm(r.lead.title).includes(title) || title.includes(norm(r.lead.roleGuess ?? "~")))) ||
    rows[0]
  );
}

function leadTitle(c: Pick<Classified, "jobTitle" | "jobRef">, company: string): string {
  if (!c.jobTitle) return `Application at ${company}`;
  return c.jobRef ? `${c.jobTitle} (${c.jobRef})` : c.jobTitle;
}

/** Creates an application for an "Applied" email about a company Radar doesn't track yet. */
async function createLeadFromMail(c: Classified, m: FullMessage) {
  const name = c.company!.trim();
  const nameKey = `mail-${norm(name).replace(/ /g, "-")}`;
  const isMnc = await db
    .select({ id: employers.id })
    .from(employers)
    .where(or(ilike(employers.name, name), ilike(employers.name, `${name}%`)))
    .limit(1);
  const [company] = await db
    .insert(companies)
    .values({ name, nameKey })
    .onConflictDoUpdate({ target: companies.nameKey, set: { updatedAt: new Date() } })
    .returning();
  const [lead] = await db
    .insert(leads)
    .values({
      companyId: company.id,
      source: isMnc.length ? "MNC" : "MANUAL",
      title: leadTitle(c, name),
      roleGuess: c.jobTitle,
      jobRef: c.jobRef,
      status: "NEW",
      notes: `Added automatically from the email "${m.subject}".`,
    })
    .returning();
  await db.insert(events).values({ leadId: lead.id, type: "CAPTURED", meta: { via: "email", subject: m.subject } });
  return lead;
}

function parseWhen(s: string | null): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const NEXT_STEP: Partial<Record<MailKind, string>> = { ONLINE_TEST: "Online test", INTERVIEW: "Interview" };

/** Moves an application to the stage an email implies (never backwards, except rejections). */
export async function applyToLead(
  lead: { id: string; status: LeadStatus; appliedAt: Date | null; nextStepAt: Date | null },
  c: Classified,
  m: FullMessage,
): Promise<boolean> {
  const target = KIND_TO_STATUS[c.kind];
  if (!target) return false;
  const when = parseWhen(c.eventAt);
  const forward = STAGE_RANK[target] > STAGE_RANK[lead.status];
  const rejection = target === "REJECTED" && lead.status !== "OFFER" && lead.status !== "REJECTED";
  const sameStageNewDate = target === lead.status && when && when.getTime() !== lead.nextStepAt?.getTime();
  if (!forward && !rejection && !sameStageNewDate) return false;

  const receivedAt = new Date(m.internalDate);
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({
        status: target,
        lastActivityAt: receivedAt,
        ...(target === "APPLIED" && !lead.appliedAt ? { appliedAt: receivedAt } : {}),
        ...(NEXT_STEP[c.kind] ? { nextStep: NEXT_STEP[c.kind], nextStepAt: when } : {}),
        ...(target === "REJECTED" || target === "OFFER" ? { nextStep: null, nextStepAt: null } : {}),
      })
      .where(eq(leads.id, lead.id));
    if (target !== lead.status) {
      await tx.insert(events).values({
        leadId: lead.id,
        type: "STATUS_CHANGED",
        meta: { from: lead.status, to: target, via: "email", subject: m.subject },
      });
    }
  });
  return true;
}

export type MailScanReport = { scanned: number; updated: number; review: number; ignored: number; created: number; error?: string };

/** One pass over recent job emails. Each email is processed once. */
export async function scanMail(opts: { days?: number; llm?: LlmFn; log?: (s: string) => void } = {}): Promise<MailScanReport> {
  const log = opts.log ?? (() => {});
  const llm = opts.llm ?? (llmJson as unknown as LlmFn);
  const report: MailScanReport = { scanned: 0, updated: 0, review: 0, ignored: 0, created: 0 };
  const found = await searchMessages(mailQuery(opts.days ?? 3), 30);
  if (!found.length) return report;
  const seen = new Set(
    (await db.select({ id: mailEvents.gmailId }).from(mailEvents)).map((r) => r.id),
  );
  for (const { id } of found.filter((f) => !seen.has(f.id))) {
    report.scanned++;
    const m = await getMessage(id);
    let c: Classified;
    try {
      c = await classifyMail(m, llm);
    } catch (e) {
      log(`mail ${id}: could not classify (${(e as Error).message}) — will retry next run`);
      report.scanned--;
      continue;
    }
    const status = await decide(c, m, report);
    await db
      .insert(mailEvents)
      .values({
        gmailId: m.id,
        threadId: m.threadId,
        fromAddr: m.from.slice(0, 300),
        subject: m.subject.slice(0, 500),
        receivedAt: new Date(m.internalDate),
        kind: c.jobRelated ? c.kind : "OTHER",
        company: c.company,
        jobTitle: c.jobTitle,
        jobRef: c.jobRef,
        eventAt: parseWhen(c.eventAt),
        summary: c.summary,
        confidence: Math.round(c.confidence),
        leadId: status.leadId,
        status: status.status,
      })
      .onConflictDoNothing();
    log(`mail "${m.subject.slice(0, 60)}" → ${c.kind} (${c.company ?? "?"}) → ${status.status}`);
  }
  return report;
}

async function decide(c: Classified, m: FullMessage, report: MailScanReport): Promise<{ status: string; leadId: string | null }> {
  if (!c.jobRelated || c.kind === "OTHER") {
    report.ignored++;
    return { status: "ignored", leadId: null };
  }
  if (c.confidence < 60 || !c.company) {
    report.review++;
    return { status: "review", leadId: null };
  }
  let hit = await findLead(c);
  if (!hit && c.kind === "APPLIED") {
    const lead = await createLeadFromMail(c, m);
    report.created++;
    hit = { lead, company: null as never };
  }
  if (!hit) {
    report.review++;
    return { status: "review", leadId: null };
  }
  const changed = await applyToLead(hit.lead, c, m);
  if (changed) report.updated++;
  return { status: "applied", leadId: hit.lead.id };
}
