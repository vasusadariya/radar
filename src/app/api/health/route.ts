import { sql } from "drizzle-orm";
import { db } from "@/db";

export const dynamic = "force-dynamic";

/**
 * Health + keep-warm. Pinged every few minutes by .github/workflows/keep-warm.yml so
 * the server and its database connection stay hot (no 1–2 s cold start on your first click).
 */
export async function GET() {
  const t = Date.now();
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, db: true, ms: Date.now() - t });
  } catch {
    return Response.json({ ok: true, db: false, ms: Date.now() - t }, { status: 503 });
  }
}
