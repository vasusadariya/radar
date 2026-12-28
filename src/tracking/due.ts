/** Which reminders are due — pure logic, no database (easy to test). */
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const GHOST_AFTER_DAYS = 21;

export type Reminder = { leadId: string; kind: string; dueKey: string; title: string; body: string };

type Row = {
  id: string;
  status: string;
  company: string;
  title: string;
  nextStep: string | null;
  nextStepAt: Date | null;
  appliedAt: Date | null;
  lastActivityAt: Date | null;
  updatedAt: Date;
};

const fmt = (d: Date) =>
  d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Which reminders are due right now (pure, so it's easy to test). */
export function dueReminders(rows: Row[], now = new Date()): Reminder[] {
  const out: Reminder[] = [];
  for (const r of rows) {
    const soon = r.nextStepAt && r.nextStepAt.getTime() > now.getTime() && r.nextStepAt.getTime() - now.getTime() <= DAY;
    if (soon && r.status === "ONLINE_TEST") {
      out.push({ leadId: r.id, kind: "test_due", dueKey: r.nextStepAt!.toISOString(), title: `${r.company}: online test due ${fmt(r.nextStepAt!)}`, body: r.title });
    }
    if (soon && r.status === "INTERVIEW") {
      out.push({ leadId: r.id, kind: "interview_soon", dueKey: r.nextStepAt!.toISOString(), title: `${r.company}: ${r.nextStep ?? "interview"} ${fmt(r.nextStepAt!)}`, body: `${r.title} — prepare today.` });
    }
    const since = r.lastActivityAt ?? r.updatedAt;
    if (r.status === "REFERRED" && now.getTime() - since.getTime() >= 12 * HOUR) {
      out.push({ leadId: r.id, kind: "apply_with_referral", dueKey: since.toISOString(), title: `${r.company}: apply with your referral`, body: `${r.title} — referrals go stale fast; apply today.` });
    }
    const appliedFor = r.appliedAt ?? since;
    if (r.status === "APPLIED" && now.getTime() - Math.max(appliedFor.getTime(), since.getTime()) >= GHOST_AFTER_DAYS * DAY) {
      out.push({ leadId: r.id, kind: "maybe_ghosted", dueKey: since.toISOString(), title: `${r.company}: no news in ${GHOST_AFTER_DAYS} days`, body: `${r.title} — mark it as ghosted, or nudge your referrer.` });
    }
  }
  return out;
}

