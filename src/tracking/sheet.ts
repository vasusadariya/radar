import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { companies, db, leads, settings } from "@/db";
import { googleApi, grantedScopes, SHEETS_SCOPE } from "@/lib/gmail";
import { STATUS_LABEL, trackOf, type LeadStatus } from "@/lib/statuses";

/**
 * Keeps a "Radar — Applications" Google Sheet in step with Radar: one row per
 * application. Radar creates the sheet itself (drive.file scope = it can only
 * touch files it made) and rewrites it whenever something changed.
 */

const APP_URL = process.env.APP_URL ?? "https://radar.vasusadariya.dev";
const SHEET_TAB = "Applications";

export const COLUMNS = [
  "Company",
  "Role",
  "Job ID",
  "Track",
  "Stage",
  "Applied on",
  "Next step",
  "Next step date",
  "Last update",
  "Job link",
  "Radar link",
  "Notes",
] as const;

export type SheetState = { spreadsheetId: string; url: string; lastSyncedAt?: string; hash?: string; error?: string | null };

const day = (d: Date | null) => (d ? d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "");
const dateTime = (d: Date | null) =>
  d ? d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

/** Every application as spreadsheet rows (used by the Google Sheet and the Excel download). */
export async function applicationRows(): Promise<string[][]> {
  const rows = await db
    .select({ lead: leads, company: companies.name })
    .from(leads)
    .innerJoin(companies, eq(leads.companyId, companies.id))
    .orderBy(desc(leads.updatedAt));
  return rows
    .filter(({ lead }) => lead.status !== "NEW" || lead.source === "MNC" || lead.appliedAt)
    .map(({ lead, company }) => [
      company,
      lead.roleGuess ?? lead.title,
      lead.jobRef ?? "",
      trackOf(lead.source) === "MNC" ? "MNC" : "Startup",
      STATUS_LABEL[lead.status as LeadStatus] ?? lead.status,
      day(lead.appliedAt),
      lead.nextStep ?? "",
      dateTime(lead.nextStepAt),
      day(lead.lastActivityAt ?? lead.updatedAt),
      lead.postUrl ?? "",
      `${APP_URL}/leads/${lead.id}`,
      (lead.notes ?? "").replace(/\s+/g, " ").slice(0, 300),
    ]);
}

export async function getSheetState(): Promise<SheetState | null> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "google_sheet"));
  return (row?.value as SheetState) ?? null;
}
async function setSheetState(v: SheetState) {
  await db.insert(settings).values({ key: "google_sheet", value: v }).onConflictDoUpdate({ target: settings.key, set: { value: v, updatedAt: new Date() } });
}

export async function sheetsAllowed(): Promise<boolean> {
  return (await grantedScopes()).includes(SHEETS_SCOPE);
}

async function createSheet(): Promise<SheetState> {
  const r = await googleApi<{ spreadsheetId: string; spreadsheetUrl: string; sheets: { properties: { sheetId: number } }[] }>(
    "https://sheets.googleapis.com/v4/spreadsheets",
    {
      method: "POST",
      body: JSON.stringify({
        properties: { title: "Radar — Applications", timeZone: "Asia/Kolkata" },
        sheets: [{ properties: { title: SHEET_TAB, gridProperties: { frozenRowCount: 1 } } }],
      }),
    },
  );
  const sheetId = r.sheets[0]?.properties.sheetId ?? 0;
  // Bold, shaded header row.
  await googleApi(`https://sheets.googleapis.com/v4/spreadsheets/${r.spreadsheetId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({
      requests: [
        {
          repeatCell: {
            range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.9, green: 0.96, blue: 0.93 } } },
            fields: "userEnteredFormat(textFormat,backgroundColor)",
          },
        },
      ],
    }),
  });
  const state = { spreadsheetId: r.spreadsheetId, url: r.spreadsheetUrl };
  await setSheetState(state);
  return state;
}

/** Writes all applications to the sheet if anything changed. Creates the sheet the first time. */
export async function syncSheet(opts: { force?: boolean; create?: boolean } = {}): Promise<{ synced: boolean; url?: string; rows?: number; skipped?: string }> {
  let state = await getSheetState();
  if (!state && !opts.create) return { synced: false, skipped: "no sheet yet" };
  if (!(await sheetsAllowed())) return { synced: false, skipped: "Google connection needs Sheets permission — reconnect on Profile" };
  state ??= await createSheet();

  const rows = await applicationRows();
  const values = [Array.from(COLUMNS), ...rows];
  const hash = createHash("sha256").update(JSON.stringify(values)).digest("hex");
  if (!opts.force && hash === state.hash) return { synced: false, url: state.url, rows: rows.length, skipped: "no changes" };

  const base = `https://sheets.googleapis.com/v4/spreadsheets/${state.spreadsheetId}/values`;
  try {
    await googleApi(`${base}/${encodeURIComponent(SHEET_TAB)}:clear`, { method: "POST", body: "{}" });
    const firstCell = encodeURIComponent(SHEET_TAB + "!A1");
    await googleApi(`${base}/${firstCell}?valueInputOption=USER_ENTERED`, {
      method: "PUT",
      body: JSON.stringify({ range: `${SHEET_TAB}!A1`, majorDimension: "ROWS", values }),
    });
  } catch (e) {
    const msg = (e as Error).message;
    // Sheet deleted in Drive? Start a new one next time.
    if (/404|not found/i.test(msg)) await db.delete(settings).where(eq(settings.key, "google_sheet"));
    else await setSheetState({ ...state, error: msg });
    throw e;
  }
  await setSheetState({ ...state, hash, lastSyncedAt: new Date().toISOString(), error: null });
  return { synced: true, url: state.url, rows: rows.length };
}
