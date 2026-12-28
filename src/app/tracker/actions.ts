"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, leads, mailEvents } from "@/db";
import { getMessage, gmailAccount } from "@/lib/gmail";
import { applyToLead, scanMail, type MailKind } from "@/tracking/mail";
import { syncSheet } from "@/tracking/sheet";

type Res = { error?: string; message?: string };

export async function scanNow(): Promise<Res> {
  if (!(await gmailAccount())) return { error: "Connect Gmail on the Profile page first" };
  try {
    const r = await scanMail({ days: 14 });
    revalidatePath("/tracker");
    return { message: `Read ${r.scanned} new email${r.scanned === 1 ? "" : "s"}: ${r.updated} updated, ${r.created} added, ${r.review} to review` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function syncSheetNow(): Promise<Res & { url?: string }> {
  try {
    const r = await syncSheet({ create: true, force: true });
    revalidatePath("/tracker");
    if (!r.synced) return { error: r.skipped ?? "Couldn't sync" };
    return { message: `Google Sheet updated: ${r.rows} applications`, url: r.url };
  } catch (e) {
    const msg = (e as Error).message;
    if (/has not been used|disabled/i.test(msg)) return { error: "Turn on the Google Sheets API in Google Cloud (see setup steps), then try again" };
    return { error: msg };
  }
}

/** "Needs review" email: attach it to an application (applies its stage), or ignore it. */
export async function resolveMail(mailId: string, leadId: string | null): Promise<Res> {
  const [ev] = await db.select().from(mailEvents).where(eq(mailEvents.id, mailId));
  if (!ev) return { error: "Email not found" };
  if (!leadId) {
    await db.update(mailEvents).set({ status: "ignored" }).where(eq(mailEvents.id, mailId));
    revalidatePath("/tracker");
    return { message: "Ignored" };
  }
  const [lead] = await db.select().from(leads).where(eq(leads.id, leadId));
  if (!lead) return { error: "Application not found" };
  const m = await getMessage(ev.gmailId).catch(() => null);
  const changed = await applyToLead(
    lead,
    {
      jobRelated: true,
      kind: ev.kind as MailKind,
      company: ev.company,
      jobTitle: ev.jobTitle,
      jobRef: ev.jobRef,
      eventAt: ev.eventAt?.toISOString() ?? null,
      summary: ev.summary ?? "",
      confidence: 100,
    },
    m ?? { id: ev.gmailId, threadId: ev.threadId ?? "", internalDate: ev.receivedAt?.getTime() ?? Date.now(), from: ev.fromAddr ?? "", subject: ev.subject ?? "", text: "", html: "" },
  );
  await db.update(mailEvents).set({ status: "applied", leadId }).where(eq(mailEvents.id, mailId));
  revalidatePath("/tracker");
  revalidatePath(`/leads/${leadId}`);
  syncSheet().catch(() => {});
  return { message: changed ? "Application updated" : "Linked (stage unchanged)" };
}
