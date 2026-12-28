import ExcelJS from "exceljs";
import { applicationRows, COLUMNS } from "@/tracking/sheet";

export const dynamic = "force-dynamic";

/** Download every application as an Excel file (same columns as the Google Sheet). */
export async function GET() {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Radar";
  const ws = wb.addWorksheet("Applications", { views: [{ state: "frozen", ySplit: 1 }] });
  const WIDE = new Set(["Job link", "Radar link", "Notes"]);
  const width = (c: string) => {
    if (WIDE.has(c)) return 40;
    return c === "Role" ? 36 : 16;
  };
  ws.columns = COLUMNS.map((c) => ({ header: c, key: c, width: width(c) }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6F5EE" } };
  for (const r of await applicationRows()) ws.addRow(r);
  ws.autoFilter = { from: "A1", to: { row: 1, column: COLUMNS.length } };
  const buf = await wb.xlsx.writeBuffer();
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return new Response(buf, {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="radar-applications-${date}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
