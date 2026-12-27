// End-to-end watcher test against a real Postgres (RUN_DB_TESTS=1 DATABASE_URL=...).
import { test } from "node:test";
import assert from "node:assert/strict";

const run = process.env.RUN_DB_TESTS === "1";

test("watcher: baseline first, then alerts only new fresher jobs in your cities", { skip: !run }, async () => {
  process.env.TELEGRAM_BOT_TOKEN = "test-token";
  delete process.env.GEMINI_API_KEY;
  delete process.env.GROQ_API_KEY;
  const { db, employers, jobPostings, notifications, closeDb } = await import("../src/db");
  const { eq } = await import("drizzle-orm");
  const { runWatch } = await import("../src/jobs/watch");
  const { setTelegramChat, setSetting, DEFAULT_ALERTS } = await import("../src/jobs/alerts");

  await setTelegramChat({ chatId: 42, name: "Vasu" });
  await setSetting("mnc_alerts", { ...DEFAULT_ALERTS, quietStart: 0, quietEnd: 0 }); // no quiet hours in tests
  const [visa] = await db.select().from(employers).where(eq(employers.slug, "visa"));
  await db.update(employers).set({ baselined: false }).where(eq(employers.id, visa.id));
  await db.delete(jobPostings).where(eq(jobPostings.employerId, visa.id));

  let listing = [
    { title: "Staff SW Engineer", externalPath: "/job/IN---Bengaluru-India/Staff_REF1", locationsText: "IN - Bengaluru, India", postedOn: "Posted 2 Days Ago", bulletFields: ["REF1"] },
  ];
  const sent: unknown[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (url.includes("api.telegram.org")) {
      sent.push(JSON.parse(String(init?.body)));
      return json({ ok: true, result: {} });
    }
    if (url.endsWith("/jobs")) {
      return json({
        total: listing.length,
        facets: [{ facetParameter: "locationMainGroup", values: [{ descriptor: "Location Country", facetParameter: "locationCountry", values: [{ descriptor: "India", id: "IND" }] }] }],
        jobPostings: listing,
      });
    }
    if (url.includes("REF2")) return json({ jobPostingInfo: { jobDescription: "<p>Graduates with 0-1 years of experience</p>", startDate: new Date().toISOString().slice(0, 10), location: "IN - Pune, India" } });
    if (url.includes("REF3")) return json({ jobPostingInfo: { jobDescription: "<p>8+ years of experience</p>", location: "IN - Bengaluru, India" } });
    if (url.includes("REF4")) return json({ jobPostingInfo: { jobDescription: "<p>0-2 years of experience</p>", location: "IN - Kochi, India" } });
    return new Response("nope", { status: 404 });
  }) as typeof fetch;

  try {
    // 1) First scan: remembers what's open, no alerts.
    let [r] = await runWatch({ only: ["visa"] });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.new, 1);
    assert.equal(sent.length, 0);

    // 2) Three new jobs: fresher in Pune (alert), senior (no), fresher in Kochi (not your city).
    listing = [
      { title: "Software Engineer", externalPath: "/job/IN---Pune-India/SE_REF2", locationsText: "IN - Pune, India", postedOn: "Posted Today", bulletFields: ["REF2"] },
      { title: "Lead Engineer", externalPath: "/job/IN---Bengaluru-India/Lead_REF3", locationsText: "IN - Bengaluru, India", postedOn: "Posted Today", bulletFields: ["REF3"] },
      { title: "Software Engineer", externalPath: "/job/IN---Kochi-India/SE_REF4", locationsText: "IN - Kochi, India", postedOn: "Posted Today", bulletFields: ["REF4"] },
      ...listing,
    ];
    [r] = await runWatch({ only: ["visa"] });
    assert.equal(r.ok, true, r.error);
    assert.equal(r.new, 3);
    assert.equal(r.alerts, 1);
    assert.equal(sent.length, 1);
    const msg = sent[0] as { chat_id: number; text: string; reply_markup: { inline_keyboard: { url: string }[][] } };
    assert.equal(msg.chat_id, 42);
    assert.match(msg.text, /Visa/);
    assert.match(msg.text, /Pune/);
    assert.match(msg.reply_markup.inline_keyboard[0][0].url, /myworkdayjobs\.com/);

    // 3) Running again sends nothing new (no duplicates).
    [r] = await runWatch({ only: ["visa"] });
    assert.equal(r.new, 0);
    assert.equal(sent.length, 1);

    const rows = await db.select().from(jobPostings).where(eq(jobPostings.employerId, visa.id));
    const byId = Object.fromEntries(rows.map((x) => [x.externalId, x]));
    assert.equal(byId.REF2.fresher, true);
    assert.equal(byId.REF2.experienceMin, 0);
    assert.equal(byId.REF3.fresher, false);
    assert.deepEqual(byId.REF4.cities, ["Kochi"]);
    const notes = await db.select().from(notifications);
    assert.ok(notes.some((n) => n.channel === "telegram" && n.status === "sent"));
  } finally {
    globalThis.fetch = orig;
    await closeDb();
  }
});
