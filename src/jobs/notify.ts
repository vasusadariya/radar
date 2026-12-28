import * as webpush from "web-push";
import { getPushSubs, getTelegramChat, setPushSubs } from "./alerts";

export type JobAlert = {
  id: string;
  company: string;
  title: string;
  location: string | null;
  url: string;
  level: string;
  experienceMin: number | null;
  roleFamily: string | null;
  postedAt: Date | null;
};

const APP_URL = process.env.APP_URL ?? "https://radar.vasusadariya.dev";
const LEVEL_LABEL: Record<string, string> = {
  INTERN_6M: "6-month intern",
  INTERN: "Internship",
  FRESHER: "Fresher",
  UNKNOWN: "Entry level",
  EXPERIENCED: "Experienced",
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function ago(d: Date | null): string {
  if (!d) return "";
  const h = Math.max(0, Math.round((Date.now() - d.getTime()) / 3_600_000));
  if (h < 1) return "posted just now";
  if (h < 24) return `posted ${h}h ago`;
  return `posted ${Math.round(h / 24)}d ago`;
}

function facts(j: JobAlert): string {
  return [
    LEVEL_LABEL[j.level] ?? j.level,
    j.experienceMin === 0 ? "0 yrs" : null,
    j.roleFamily,
    ago(j.postedAt),
  ]
    .filter(Boolean)
    .join(" · ");
}

// ---------------------------------------------------------------- Telegram

export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);

export async function telegram(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as { ok: boolean; result?: unknown; description?: string };
  if (!json.ok) throw new Error(`Telegram: ${json.description ?? res.status}`);
  return json.result;
}

/** Finds the chat of whoever last messaged the bot (used once, from "Connect Telegram"). */
export async function findTelegramChat(): Promise<{ chatId: number; name: string } | null> {
  const updates = (await telegram("getUpdates", { limit: 20 })) as {
    message?: { chat: { id: number; first_name?: string; username?: string } };
  }[];
  const last = [...updates].reverse().find((u) => u.message?.chat);
  if (!last?.message) return null;
  const c = last.message.chat;
  return { chatId: c.id, name: c.first_name ?? c.username ?? "you" };
}

async function sendTelegram(chatId: number, text: string, buttons?: { text: string; url: string }[][]) {
  await telegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

// ---------------------------------------------------------------- web push

export const pushConfigured = () => Boolean(process.env.VAPID_PRIVATE_KEY && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);

async function sendPush(payload: { title: string; body: string; url: string; tag: string }) {
  if (!pushConfigured()) return { sent: 0 };
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT ?? "mailto:vasu10.nit.dev@gmail.com",
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  const subs = await getPushSubs();
  const alive = [];
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "high" });
      sent++;
      alive.push(s);
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code !== 404 && code !== 410) alive.push(s); // 404/410 = that browser unsubscribed
    }
  }
  if (alive.length !== subs.length) await setPushSubs(alive);
  return { sent };
}

// ---------------------------------------------------------------- public

const errorText = (e: unknown) => `failed: ${(e as Error).message}`;
const plural = (n: number) => (n > 1 ? "s" : "");

/** Sends to the connected Telegram chat. Returns "sent", "failed: …", or null when Telegram isn't set up. */
async function toTelegram(text: string, buttons: { text: string; url: string }[][]): Promise<string | null> {
  if (!telegramConfigured()) return null;
  const chat = await getTelegramChat();
  if (!chat) return null;
  try {
    await sendTelegram(chat.chatId, text, buttons);
    return "sent";
  } catch (e) {
    return errorText(e);
  }
}

/** Sends to every subscribed phone/laptop. Returns "sent", "failed: …", or null when nothing is subscribed. */
async function toPush(payload: { title: string; body: string; url: string; tag: string }): Promise<string | null> {
  try {
    const r = await sendPush(payload);
    return r.sent ? "sent" : null;
  } catch (e) {
    return errorText(e);
  }
}

function collect(entries: [string, string | null][]): Record<string, string> {
  return Object.fromEntries(entries.filter((e): e is [string, string] => e[1] !== null));
}

/** Sends one job alert everywhere that's set up. Returns which channels worked. */
export async function notifyJob(j: JobAlert, channels: { telegram: boolean; push: boolean }) {
  const radarUrl = `${APP_URL}/jobs?job=${j.id}`;
  const text = `🟢 <b>${esc(j.company)}</b> — ${esc(j.title)}\n📍 ${esc(j.location ?? "India")}\n${esc(facts(j))}`;
  const telegramResult = channels.telegram
    ? await toTelegram(text, [[{ text: "Apply ↗", url: j.url }, { text: "Open in Radar", url: radarUrl }]])
    : null;
  const pushResult = channels.push
    ? await toPush({ title: `${j.company}: ${j.title}`, body: [j.location, facts(j)].filter(Boolean).join(" · "), url: radarUrl, tag: j.id })
    : null;
  return collect([
    ["telegram", telegramResult],
    ["push", pushResult],
  ]);
}

/** Morning summary of matches that arrived during quiet hours. */
export async function notifyDigest(jobs: JobAlert[], channels: { telegram: boolean; push: boolean }) {
  if (!jobs.length) return {};
  const heading = `${jobs.length} new fresher job${plural(jobs.length)} overnight`;
  const lines = jobs
    .slice(0, 25)
    .map((j) => `• <b>${esc(j.company)}</b> — <a href="${esc(j.url)}">${esc(j.title)}</a> (${esc(j.location ?? "India")})`);
  const telegramResult = channels.telegram
    ? await toTelegram(`☀️ <b>${heading}</b>\n\n${lines.join("\n")}`, [[{ text: "See all in Radar", url: `${APP_URL}/jobs` }]])
    : null;
  const pushResult = channels.push
    ? await toPush({
        title: heading,
        body: jobs
          .slice(0, 4)
          .map((j) => `${j.company}: ${j.title}`)
          .join(" · "),
        url: `${APP_URL}/jobs`,
        tag: "digest",
      })
    : null;
  return collect([
    ["telegram", telegramResult],
    ["push", pushResult],
  ]);
}

/** A plain reminder/notice (not a job) to every connected channel. */
export async function notifyText(n: { title: string; body: string; url: string; tag: string }, channels: { telegram: boolean; push: boolean }) {
  const telegramResult = channels.telegram
    ? await toTelegram(`⏰ <b>${esc(n.title)}</b>\n${esc(n.body)}`, [[{ text: "Open in Radar", url: n.url }]])
    : null;
  const pushResult = channels.push ? await toPush(n) : null;
  return collect([
    ["telegram", telegramResult],
    ["push", pushResult],
  ]);
}

export async function sendTestAlert() {
  return notifyJob(
    {
      id: "test",
      company: "Radar",
      title: "Test alert — notifications are working",
      location: "Bengaluru",
      url: APP_URL,
      level: "FRESHER",
      experienceMin: 0,
      roleFamily: "SDE",
      postedAt: new Date(),
    },
    { telegram: true, push: true },
  );
}
