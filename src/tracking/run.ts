import { gmailAccount } from "@/lib/gmail";
import { scanMail } from "./mail";
import { sendReminders } from "./reminders";
import { syncSheet } from "./sheet";

/** Email updates → reminders → Google Sheet. Each step runs even if an earlier one fails. */
export async function runTracking(log: (s: string) => void = () => {}) {
  const out: Record<string, string> = {};
  if (await gmailAccount()) {
    try {
      const r = await scanMail({ log });
      out.mail = `${r.scanned} emails read, ${r.updated} applications updated, ${r.created} added, ${r.review} to review`;
    } catch (e) {
      out.mail = `failed: ${(e as Error).message}`;
    }
  } else {
    out.mail = "skipped (Gmail not connected)";
  }
  try {
    out.reminders = `${await sendReminders(log)} sent`;
  } catch (e) {
    out.reminders = `failed: ${(e as Error).message}`;
  }
  try {
    const s = await syncSheet();
    out.sheet = s.synced ? `synced ${s.rows} rows` : `skipped (${s.skipped})`;
  } catch (e) {
    out.sheet = `failed: ${(e as Error).message}`;
  }
  for (const [k, v] of Object.entries(out)) log(`${k}: ${v}`);
  return out;
}
