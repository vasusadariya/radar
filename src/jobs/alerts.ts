import { eq } from "drizzle-orm";
import { db, settings } from "@/db";
import { DEFAULT_ALERTS, type AlertSettings } from "./rules";

export * from "./rules";

async function getSetting<T>(key: string): Promise<T | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return (row?.value as T) ?? null;
}
export async function setSetting(key: string, value: unknown) {
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

export async function getAlertSettings(): Promise<AlertSettings> {
  return { ...DEFAULT_ALERTS, ...((await getSetting<Partial<AlertSettings>>("mnc_alerts")) ?? {}) };
}

export type PushSub = { endpoint: string; keys: { p256dh: string; auth: string }; label?: string };
export const getPushSubs = async () => (await getSetting<PushSub[]>("push_subscriptions")) ?? [];
export const setPushSubs = (subs: PushSub[]) => setSetting("push_subscriptions", subs);
export const getTelegramChat = () => getSetting<{ chatId: number; name?: string }>("telegram_chat");
export const setTelegramChat = (v: { chatId: number; name?: string } | null) => setSetting("telegram_chat", v);

