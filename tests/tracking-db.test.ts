// Email → application updates against a real Postgres, with Gmail and the AI stubbed.
import { test } from "node:test";
import assert from "node:assert/strict";

const run = process.env.RUN_DB_TESTS === "1";

test("scanMail: moves applications along from job emails, asks when unsure, never twice", { skip: !run }, async () => {
  process.env.AUTH_SECRET ??= "test-secret-test-secret-123";
  process.env.GOOGLE_CLIENT_ID ??= "x";
  process.env.GOOGLE_CLIENT_SECRET ??= "y";
  const { db, companies, leads, integrations, mailEvents, closeDb } = await import("../src/db");
  const { eq } = await import("drizzle-orm");
  const { encrypt } = await import("../src/lib/crypto");
  const { scanMail } = await import("../src/tracking/mail");

  await db.delete(mailEvents);
  await db.delete(integrations);
  await db.insert(integrations).values({ provider: "google", accountEmail: "me@x.com", refreshTokenEnc: encrypt("refresh"), scopes: "openid" });
  const [visa] = await db.insert(companies).values({ name: "Visa", nameKey: `t-visa-${Date.now()}` }).returning();
  const [lead] = await db
    .insert(leads)
    .values({ companyId: visa.id, source: "MNC", title: "Associate Software Engineer (REF1W)", jobRef: "REF1W", status: "APPLIED", appliedAt: new Date() })
    .returning();

  const mails: Record<string, { subject: string; from: string; body: string }> = {
    m1: { subject: "Visa | Online assessment invitation", from: "Visa <no-reply@hackerrank.com>", body: "Complete the test by 30 Dec" },
    m2: { subject: "Thank you for applying to Contoso", from: "Contoso <careers@contoso.myworkdayjobs.com>", body: "We received your application for Graduate Engineer" },
    m3: { subject: "Your application", from: "jobs@unclear.com", body: "Something vague" },
    m4: { subject: "10 new jobs for you", from: "alerts@jobboard.com", body: "digest" },
  };
  const verdicts: Record<string, object> = {
    m1: { jobRelated: true, kind: "ONLINE_TEST", company: "Visa", jobTitle: "Associate Software Engineer", jobRef: "REF1W", eventAt: "2026-12-30T23:59:00+05:30", summary: "Online test invite", confidence: 95 },
    m2: { jobRelated: true, kind: "APPLIED", company: "Contoso", jobTitle: "Graduate Engineer", jobRef: "C-77", eventAt: null, summary: "Application received", confidence: 90 },
    m3: { jobRelated: true, kind: "INTERVIEW", company: "Unclear", jobTitle: null, jobRef: null, eventAt: null, summary: "?", confidence: 40 },
    m4: { jobRelated: false, kind: "OTHER", company: null, jobTitle: null, jobRef: null, eventAt: null, summary: "digest", confidence: 99 },
  };
  const orig = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
    if (url.includes("oauth2.googleapis.com/token")) return json({ access_token: "tok", expires_in: 3600 });
    if (url.includes("/messages?q=")) return json({ messages: Object.keys(mails).map((id) => ({ id, threadId: `t-${id}` })) });
    const id = /messages\/(m\d)\?format=full/.exec(url)?.[1];
    if (id) {
      const m = mails[id];
      return json({
        id,
        threadId: `t-${id}`,
        internalDate: String(Date.now()),
        payload: {
          mimeType: "text/plain",
          headers: [
            { name: "From", value: m.from },
            { name: "Subject", value: m.subject },
          ],
          body: { data: Buffer.from(m.body).toString("base64url") },
        },
      });
    }
    return new Response("nope", { status: 404 });
  }) as typeof fetch;

  const llm = (async (prompt: string) => {
    const id = Object.keys(mails).find((k) => prompt.includes(mails[k].subject))!;
    return verdicts[id];
  }) as never;

  try {
    const r = await scanMail({ llm });
    assert.equal(r.scanned, 4);
    assert.equal(r.updated, 2); // Visa moved; Contoso created + moved to Applied
    assert.equal(r.created, 1);
    assert.equal(r.review, 1);
    assert.equal(r.ignored, 1);

    const [v] = await db.select().from(leads).where(eq(leads.id, lead.id));
    assert.equal(v.status, "ONLINE_TEST");
    assert.equal(v.nextStep, "Online test");
    assert.equal(v.nextStepAt?.toISOString(), "2026-12-30T18:29:00.000Z");

    const created = await db.select({ lead: leads, company: companies }).from(leads).innerJoin(companies, eq(leads.companyId, companies.id)).where(eq(companies.name, "Contoso"));
    assert.equal(created.length, 1);
    assert.equal(created[0].lead.status, "APPLIED");
    assert.equal(created[0].lead.jobRef, "C-77");

    const events = await db.select().from(mailEvents);
    assert.equal(events.find((e) => e.gmailId === "m3")?.status, "review");

    const again = await scanMail({ llm });
    assert.equal(again.scanned, 0); // each email handled once
  } finally {
    globalThis.fetch = orig;
    await closeDb();
  }
});
