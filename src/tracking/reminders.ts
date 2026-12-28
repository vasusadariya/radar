import { and, eq, inArray } from "drizzle-orm";
import { companies, db, leads, reminders } from "@/db";
import { getAlertSettings } from "@/jobs/alerts";
import { notifyText } from "@/jobs/notify";
import { isQuietHour } from "@/jobs/rules";
import { dueReminders } from "./due";

export { dueReminders, type Reminder } from "./due";

const APP_URL = process.env.APP_URL ?? "https://radar.vasusadariya.dev";

/** Sends every due reminder once. */
export async function sendReminders(log: (s: string) => void = () => {}) {
  const alerts = await getAlertSettings();
  if (isQuietHour(alerts)) return 0;
  const rows = await db
    .select({
      id: leads.id,
      status: leads.status,
      company: companies.name,
      title: leads.title,
      nextStep: leads.nextStep,
      nextStepAt: leads.nextStepAt,
      appliedAt: leads.appliedAt,
      lastActivityAt: leads.lastActivityAt,
      updatedAt: leads.updatedAt,
    })
    .from(leads)
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .where(inArray(leads.status, ["ONLINE_TEST", "INTERVIEW", "REFERRED", "APPLIED"]));
  let sent = 0;
  for (const r of dueReminders(rows)) {
    const [fresh] = await db.insert(reminders).values({ leadId: r.leadId, kind: r.kind, dueKey: r.dueKey }).onConflictDoNothing().returning();
    if (!fresh) continue; // already sent
    const res = await notifyText({ title: r.title, body: r.body, url: `${APP_URL}/leads/${r.leadId}`, tag: `${r.kind}-${r.leadId}` }, alerts);
    if (!Object.values(res).includes("sent")) {
      await db.delete(reminders).where(and(eq(reminders.id, fresh.id))); // nothing connected yet: try again next run
      continue;
    }
    sent++;
    log(`reminder: ${r.title}`);
  }
  return sent;
}
