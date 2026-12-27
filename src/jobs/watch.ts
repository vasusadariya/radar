import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, employers, jobPostings, notifications, type Employer } from "@/db";
import { llmJson } from "@/lib/llm";
import { classifyByRules, classifyJob, citiesIn } from "./classify";
import { getAlertSettings, isQuietHour, matches, type AlertSettings } from "./alerts";
import { jobDetail, listJobs, type AtsKind, type ListedJob } from "./readers";
import { notifyDigest, notifyJob, type JobAlert } from "./notify";

const MAX_NEW_PER_EMPLOYER = 15; // details + AI per run; the rest are picked up next run
const FRESH_MS = 3 * 86_400_000; // only alert on jobs posted in the last 3 days

export type WatchReport = {
  employer: string;
  ok: boolean;
  listed: number;
  new: number;
  alerts: number;
  deferred: number;
  error?: string;
};

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

/** Marks already-known jobs as still open and returns the ones Radar hasn't seen before. */
async function splitNew(e: Employer, jobs: ListedJob[], now: Date): Promise<ListedJob[]> {
  const ids = jobs.map((j) => j.externalId);
  if (!ids.length) return [];
  const existing = await db
    .select({ externalId: jobPostings.externalId })
    .from(jobPostings)
    .where(and(eq(jobPostings.employerId, e.id), inArray(jobPostings.externalId, ids)));
  const known = new Set(existing.map((r) => r.externalId));
  if (known.size) {
    await db
      .update(jobPostings)
      .set({ lastSeenAt: now })
      .where(and(eq(jobPostings.employerId, e.id), inArray(jobPostings.externalId, [...known])));
  }
  return jobs.filter((j) => !known.has(j.externalId));
}

/** First scan of a company: remember what's already open without alerting (avoids 40 pings at once). */
async function rememberBaseline(e: Employer, fresh: ListedJob[]) {
  if (!fresh.length) return;
  await db
    .insert(jobPostings)
    .values(
      fresh.map((j) => {
        const c = classifyByRules(j.title, "");
        return {
          employerId: e.id,
          externalId: j.externalId,
          title: j.title,
          location: j.location,
          cities: citiesIn(j.location),
          url: j.url,
          postedAt: j.postedAt,
          level: c.level,
          roleFamily: c.roleFamily,
          fresher: c.level === "EXPERIENCED" ? false : null,
          classifyReason: c.reason,
          fromBaseline: true,
        };
      }),
    )
    .onConflictDoNothing();
}

async function watchEmployer(e: Employer, alerts: AlertSettings, quiet: boolean, log: (s: string) => void): Promise<WatchReport> {
  const report: WatchReport = { employer: e.name, ok: false, listed: 0, new: 0, alerts: 0, deferred: 0 };
  const now = new Date();
  try {
    const { jobs, total, config } = await listJobs(e.ats as AtsKind, e.config);
    report.listed = jobs.length;
    const fresh = await splitNew(e, jobs, now);
    report.new = fresh.length;

    if (e.baselined) {
      for (const j of fresh.slice(0, MAX_NEW_PER_EMPLOYER)) {
        const r = await handleNewJob(e, j, alerts, quiet);
        if (r === "sent") report.alerts++;
        if (r === "deferred") report.deferred++;
      }
      if (fresh.length) log(`${e.name}: ${fresh.length} new, ${report.alerts} alerted, ${report.deferred} held for the morning`);
    } else {
      await rememberBaseline(e, fresh);
      log(`${e.name}: baseline — ${fresh.length} open jobs remembered, alerts start from the next new one`);
    }

    await db
      .update(employers)
      .set({ config, openJobs: total, lastCheckedAt: now, lastOkAt: now, lastError: null, baselined: true })
      .where(eq(employers.id, e.id));
    report.ok = true;
  } catch (err) {
    report.error = (err as Error).message.slice(0, 300);
    log(`${e.name}: FAILED — ${report.error}`);
    await db.update(employers).set({ lastCheckedAt: now, lastError: report.error }).where(eq(employers.id, e.id));
  }
  return report;
}

async function handleNewJob(e: Employer, j: ListedJob, alerts: AlertSettings, quiet: boolean): Promise<"sent" | "deferred" | "none"> {
  let description = "";
  let postedAt = j.postedAt;
  let location = j.location;
  let url = j.url;
  try {
    const d = await jobDetail(e.ats as AtsKind, e.config, j);
    description = d.description;
    postedAt = d.postedAt ?? postedAt;
    location = d.location ?? location;
    url = d.url ?? url;
  } catch {
    // keep the listing data; classification falls back to the title
  }
  const c = await classifyJob(j.title, description, process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY ? llmJson : undefined);
  const cities = citiesIn(location);
  const [row] = await db
    .insert(jobPostings)
    .values({
      employerId: e.id,
      externalId: j.externalId,
      title: j.title,
      location,
      cities,
      url,
      postedAt,
      description: description.slice(0, 20_000) || null,
      level: c.level,
      experienceMin: c.experienceMin,
      roleFamily: c.roleFamily,
      fresher: c.fresher,
      classifyReason: c.reason,
      classifiedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return "none";

  const recent = !postedAt || Date.now() - postedAt.getTime() < FRESH_MS;
  if (!recent || !matches({ fresher: row.fresher, level: row.level, roleFamily: row.roleFamily, cities }, alerts)) return "none";

  if (quiet) {
    await db.insert(notifications).values({ jobId: row.id, channel: "digest", status: "deferred" });
    return "deferred";
  }
  const alert: JobAlert = {
    id: row.id,
    company: e.name,
    title: row.title,
    location,
    url,
    level: row.level,
    experienceMin: row.experienceMin,
    roleFamily: row.roleFamily,
    postedAt,
  };
  const res = await notifyJob(alert, alerts);
  const channels = Object.entries(res);
  for (const [channel, status] of channels) {
    await db.insert(notifications).values({
      jobId: row.id,
      channel,
      status: status === "sent" ? "sent" : "failed",
      error: status === "sent" ? null : status,
    });
  }
  await db.update(jobPostings).set({ notifiedAt: new Date() }).where(eq(jobPostings.id, row.id));
  return "sent";
}

async function sendHeldAlerts(alerts: AlertSettings, log: (s: string) => void) {
  const held = await db
    .select({ n: notifications, job: jobPostings, employer: employers })
    .from(notifications)
    .innerJoin(jobPostings, eq(notifications.jobId, jobPostings.id))
    .innerJoin(employers, eq(jobPostings.employerId, employers.id))
    .where(and(eq(notifications.status, "deferred"), isNull(jobPostings.notifiedAt)));
  if (!held.length) return;
  await notifyDigest(
    held.map(({ job, employer }) => ({
      id: job.id,
      company: employer.name,
      title: job.title,
      location: job.location,
      url: job.url,
      level: job.level,
      experienceMin: job.experienceMin,
      roleFamily: job.roleFamily,
      postedAt: job.postedAt,
    })),
    alerts,
  );
  await db.update(notifications).set({ status: "sent" }).where(inArray(notifications.id, held.map((h) => h.n.id)));
  await db.update(jobPostings).set({ notifiedAt: new Date() }).where(inArray(jobPostings.id, held.map((h) => h.job.id)));
  log(`Morning summary sent: ${held.length} job(s)`);
}

/** One watcher pass over every enabled company. Safe to run as often as you like. */
export async function runWatch(opts: { only?: string[]; log?: (s: string) => void } = {}): Promise<WatchReport[]> {
  const log = opts.log ?? (() => {});
  const alerts = await getAlertSettings();
  const quiet = isQuietHour(alerts);
  let list = await db.select().from(employers).where(eq(employers.enabled, true));
  if (opts.only?.length) list = list.filter((e) => opts.only!.includes(e.id) || opts.only!.includes(e.slug));
  const reports = await pool(list, 4, (e) => watchEmployer(e, alerts, quiet, log));
  if (!quiet) await sendHeldAlerts(alerts, log);
  return reports;
}
