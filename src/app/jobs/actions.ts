"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { companies, db, employers, events, jobPostings, leads } from "@/db";
import { detectAts } from "@/jobs/readers";
import { ALL_CITIES } from "@/jobs/classify";
import { getAlertSettings, getPushSubs, setPushSubs, setSetting, setTelegramChat, type AlertSettings, type PushSub } from "@/jobs/alerts";
import { findTelegramChat, sendTestAlert, telegramConfigured } from "@/jobs/notify";
import { runWatch } from "@/jobs/watch";

type Res = { error?: string; message?: string };

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

export async function saveAlertSettings(fd: FormData): Promise<Res> {
  const cur = await getAlertSettings();
  const levels = fd.getAll("levels").map(String) as AlertSettings["levels"];
  const next: AlertSettings = {
    ...cur,
    cities: fd.getAll("cities").map(String).filter((c) => ALL_CITIES.includes(c)),
    levels: levels.length ? levels : cur.levels,
    roles: fd.getAll("roles").map(String),
    quietStart: Number(fd.get("quietStart") ?? cur.quietStart),
    quietEnd: Number(fd.get("quietEnd") ?? cur.quietEnd),
    telegram: fd.get("telegram") === "on",
    push: fd.get("push") === "on",
  };
  await setSetting("mnc_alerts", next);
  revalidatePath("/jobs");
  return { message: "Alert settings saved" };
}

export async function addEmployer(name: string, url: string): Promise<Res> {
  name = name.trim();
  url = url.trim();
  if (!name || !url) return { error: "Add the company name and its careers link" };
  let found;
  try {
    found = await detectAts(url);
  } catch (e) {
    return { error: `Couldn't open that link: ${(e as Error).message}` };
  }
  if (!found) {
    return {
      error:
        "Couldn't find a supported job system on that page. Open one job, click Apply, and paste the link it takes you to (Workday, Oracle or Eightfold).",
    };
  }
  const slug = slugify(name);
  const [row] = await db
    .insert(employers)
    .values({ name, slug, ats: found.ats, config: found.config, careersUrl: url })
    .onConflictDoNothing()
    .returning();
  if (!row) return { error: `${name} is already on your list` };
  // Test-read right away so you see ✓ or the reason it failed.
  const [r] = await runWatch({ only: [row.id] });
  revalidatePath("/jobs");
  if (!r?.ok) return { error: `Added ${name}, but reading it failed: ${r?.error ?? "unknown"}` };
  return { message: `✓ Watching ${name} (${found.ats.toLowerCase()}) — ${r.new} open India jobs remembered` };
}

export async function toggleEmployer(id: string, enabled: boolean): Promise<Res> {
  await db.update(employers).set({ enabled }).where(eq(employers.id, id));
  revalidatePath("/jobs");
  return {};
}

export async function removeEmployer(id: string): Promise<Res> {
  await db.delete(employers).where(eq(employers.id, id));
  revalidatePath("/jobs");
  return { message: "Removed" };
}

export async function checkNow(): Promise<Res> {
  const reports = await runWatch();
  const fresh = reports.reduce((n, r) => n + r.new, 0);
  const alerts = reports.reduce((n, r) => n + r.alerts + r.deferred, 0);
  const failed = reports.filter((r) => !r.ok).map((r) => r.employer);
  revalidatePath("/jobs");
  const parts = [`Checked ${reports.length} companies`, `${fresh} new jobs`, alerts === 1 ? "1 alert" : `${alerts} alerts`];
  if (failed.length) parts.push(`failed: ${failed.join(", ")}`);
  return { message: parts.join(" · ") };
}

export async function connectTelegram(): Promise<Res> {
  if (!telegramConfigured()) return { error: "Add TELEGRAM_BOT_TOKEN in Vercel first (see the setup steps)" };
  const chat = await findTelegramChat();
  if (!chat) return { error: "Open your bot in Telegram, send it any message (e.g. hi), then click Connect again" };
  await setTelegramChat(chat);
  revalidatePath("/jobs");
  return { message: `Telegram connected for ${chat.name}` };
}

export async function disconnectTelegram(): Promise<Res> {
  await setTelegramChat(null);
  revalidatePath("/jobs");
  return { message: "Telegram disconnected" };
}

export async function testAlert(): Promise<Res> {
  const r = await sendTestAlert();
  const ok = Object.entries(r).filter(([, v]) => v === "sent").map(([k]) => k);
  const bad = Object.entries(r).filter(([, v]) => v !== "sent");
  if (!ok.length && !bad.length) return { error: "Nothing is connected yet — connect Telegram or enable notifications on this device" };
  if (bad.length) {
    const problems = bad.map(([k, v]) => k + " " + v).join("; ");
    return { error: `Sent via ${ok.join(", ") || "nothing"}; ${problems}` };
  }
  return { message: `Test alert sent via ${ok.join(" + ")}` };
}

export async function savePushSubscription(sub: PushSub): Promise<Res> {
  if (!sub?.endpoint || !sub.keys?.p256dh) return { error: "Invalid subscription" };
  const subs = (await getPushSubs()).filter((s) => s.endpoint !== sub.endpoint);
  subs.push(sub);
  await setPushSubs(subs);
  revalidatePath("/jobs");
  return { message: "Notifications enabled on this device" };
}

export async function removePushSubscription(endpoint: string): Promise<Res> {
  await setPushSubs((await getPushSubs()).filter((s) => s.endpoint !== endpoint));
  revalidatePath("/jobs");
  return { message: "Notifications turned off on this device" };
}

/** Puts a job on your pipeline (as an MNC lead) so it's tracked like everything else. */
export async function saveJob(jobId: string): Promise<Res & { leadId?: string }> {
  const [row] = await db
    .select({ job: jobPostings, employer: employers })
    .from(jobPostings)
    .innerJoin(employers, eq(jobPostings.employerId, employers.id))
    .where(eq(jobPostings.id, jobId));
  if (!row) return { error: "Job not found" };
  if (row.job.savedLeadId) return { message: "Already in your pipeline", leadId: row.job.savedLeadId };
  const nameKey = `mnc-${row.employer.slug}`;
  const [company] = await db
    .insert(companies)
    .values({ name: row.employer.name, nameKey, description: `${row.employer.name} careers`, geo: row.job.location })
    .onConflictDoUpdate({ target: companies.nameKey, set: { updatedAt: new Date() } })
    .returning();
  const [lead] = await db
    .insert(leads)
    .values({
      companyId: company.id,
      source: "MNC",
      title: `${row.job.title} (${row.job.externalId})`,
      postUrl: row.job.url,
      roleGuess: row.job.title,
      score: row.job.fresher ? 80 : 50,
      scoreReason: [row.job.classifyReason, row.job.location].filter(Boolean).join(" · "),
      notes: `Job ID: ${row.job.externalId}\nLink: ${row.job.url}`,
      jobRef: row.job.externalId,
      jobPostingId: row.job.id,
      lastActivityAt: new Date(),
    })
    .returning();
  await db.insert(events).values({ leadId: lead.id, type: "CAPTURED", meta: { via: "mnc-watcher", jobId } });
  await db.update(jobPostings).set({ savedLeadId: lead.id }).where(eq(jobPostings.id, jobId));
  revalidatePath("/jobs");
  revalidatePath("/");
  return { message: `Saved ${row.employer.name} to your pipeline`, leadId: lead.id };
}

export async function dismissJob(jobId: string, dismissed = true): Promise<Res> {
  await db.update(jobPostings).set({ dismissed }).where(eq(jobPostings.id, jobId));
  revalidatePath("/jobs");
  return {};
}
