import assert from "node:assert/strict";
import { test } from "node:test";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import Parser from "rss-parser";
import type { Profile } from "../src/db";
import type { LlmJson } from "../src/lib/llm";

const news = (slug: string, title: string) => ({ link: `https://news.example.test/${slug}`, title });

test("ingestFunding counts mixed feed outcomes, saves one lead, and leaves failed batches retryable", async (t) => {
  const originalUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL ||= "postgresql://localhost:5432/alibi_test";
  t.after(() => {
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });
  const { db, companies, events, feedItems, leads } = await import("../src/db");
  const { ingestFunding } = await import("../src/worker/funding");
  const publishedAt = new Date("2090-01-01T12:00:00Z");
  const now = new Date("2090-01-05T12:00:00Z");
  t.mock.method(Date, "now", () => publishedAt.getTime());
  const profile: Profile = {
    id: "me", fullName: "Sam Rivera", headline: "", bio: "", proofPoints: "",
    targetRoles: ["Backend Engineer"], primaryRole: "", employmentTypes: [], leadWith: "",
    earliestStart: "", locations: "", remoteOk: false, stages: ["SERIES_A"], skipSectors: "",
    stackStrengths: "", compFloor: "", githubUrl: "", portfolioUrl: "", linkedinUrl: "",
    emailTone: "", exampleEmails: "", updatedAt: now,
  };
  const feeds = ["Daily", "Wire", "Offline"].map((name) => ({ name, url: `https://feeds.example.test/${name}` }));
  const acme = { ...news("acme", "Acme raises $4M seed"), isoDate: publishedAt.toISOString(), contentSnippet: "Led by Atlas." };
  const duplicate = news("acme-other", "Acme bags seed funding");
  const blank = news("blank", "Another seed story");
  const missing = news("missing", "Unconfirmed seed story");
  const acquisition = news("acquisition", "Bigcorp acquires Minor for $8M");
  const known = news("known", "Already seen seed news");
  const skipped = news("tips", "How to write a README");
  const filler = (count: number, prefix: string) => Array.from({ length: count }, (_, i) => news(`${prefix}-${i}`, `Seed rumor ${prefix}-${i}`));
  const firstBatch = [acme, duplicate, blank, missing, acquisition, ...filler(3, "first")];
  const failedBatch = filler(8, "retry");
  const tail = news("tail", "Final seed rumor");
  const parse = t.mock.method(Parser.prototype, "parseURL", async (url: string) => {
    if (url === feeds[0].url) return { items: [{ ...acme, title: "Old headline: Acme raises $4M" }, ...firstBatch.slice(1), ...failedBatch, tail, known, skipped] };
    if (url === feeds[1].url) return { items: [acme] };
    assert.equal(url, feeds[2].url);
    throw new Error("feed unavailable");
  });

  type FeedRow = Pick<typeof feedItems.$inferInsert, "url" | "feed" | "title" | "isFunding">;
  const marked: FeedRow[] = [];
  const lookups: unknown[][] = [];
  const savedLeads: unknown[] = [];
  const savedEvents: unknown[] = [];
  const upserts: unknown[] = [];
  const dialect = new PgDialect();
  t.mock.method(db, "select", (() => ({ from: (table: unknown) => {
    assert.equal(table, feedItems);
    return { where: async (filter: SQL) => {
      const urls = dialect.sqlToQuery(filter).params;
      lookups.push(urls);
      return [known.link, ...marked.map((row) => row.url)].filter((url) => urls.includes(url)).map((url) => ({ url }));
    } };
  } })) as unknown as typeof db.select);
  t.mock.method(db, "insert", ((table: unknown) => {
    assert.equal(table, feedItems);
    return { values: (rows: FeedRow | FeedRow[]) => ({
      onConflictDoNothing: async () => { marked.push(...[rows].flat()); },
    }) };
  }) as unknown as typeof db.insert);
  const tx = {
    insert: (table: unknown) => ({ values: (row: Record<string, unknown>) => {
      if (table === companies) {
        upserts.push(row);
        return { onConflictDoUpdate: () => ({ returning: async () => [{ ...row, id: "acme-company" }] }) };
      }
      if (table === leads) {
        savedLeads.push(row);
        return { returning: async () => [{ id: "acme-lead" }] };
      }
      assert.equal(table, events);
      savedEvents.push(row);
    } }),
    select: () => ({ from: (table: unknown) => {
      assert.equal(table, leads);
      return { where: (filter: SQL) => ({ limit: async (count: number) => {
        assert.equal(count, 1);
        assert.deepEqual(dialect.sqlToQuery(filter).params, ["acme-company", "FUNDING", "2089-12-06T12:00:00.000Z"]);
        return savedLeads.length ? [{ id: "acme-lead" }] : [];
      } }) };
    } }),
  };
  t.mock.method(db, "transaction", ((run: (transaction: typeof tx) => Promise<unknown>) => run(tx)) as unknown as typeof db.transaction);

  const prompts: string[] = [];
  const logs: string[] = [];
  const llm: LlmJson = async (prompt, schema) => {
    prompts.push(prompt);
    if (prompts.length === 2) throw new Error("model unavailable");
    return schema.parse({ items: prompts.length === 1 ? [
      { index: 4, isFunding: false, company: "Bigcorp" },
      { index: 2, isFunding: true, company: "   " },
      { index: 1, isFunding: true, company: "Acme, Inc.", round: "Seed" },
      { index: 0, isFunding: true, company: " Acme AI ", round: "Seed", amount: "$4M", fit: 70, fitReason: "Hiring engineers" },
      ...[5, 6, 7].map((index) => ({ index, isFunding: false })),
    ] : [{ index: 0, isFunding: false }] });
  };
  const opts = { feeds, llm, profile, now, log: (msg: string) => logs.push(msg), budgetMs: 0 };
  const feedStats = { feedsOk: 2, feedsFailed: ["Offline: feed unavailable"], seen: 19 };
  const zeroWork = { newItems: 0, sentToLlm: 0, fundingFound: 0, leadsCreated: 0, duplicates: 0 };
  assert.deepEqual(await ingestFunding(opts), {
    ...feedStats, newItems: 18, sentToLlm: 17, fundingFound: 2, leadsCreated: 1, duplicates: 1,
  });
  assert.deepEqual(parse.mock.calls.map(({ arguments: args }) => args), feeds.map(({ url }) => [url]));
  assert.deepEqual(lookups, [[...firstBatch, ...failedBatch, tail, known, skipped].map((item) => item.link)]);
  assert.deepEqual(prompts.map((prompt) => prompt.match(/^\[\d+\] TITLE: .+$/gm)),
    [firstBatch, failedBatch, [tail]].map((batch) => batch.map((item, i) => `[${i}] TITLE: ${item.title}`)));
  assert.ok(prompts[0].includes("Target roles: Backend Engineer"));
  assert.ok(prompts[0].includes("SOURCE: Wire\nSNIPPET: Led by Atlas."));
  const feedRow = (item: ReturnType<typeof news>, feed: string, isFunding: boolean): FeedRow => ({
    url: item.link, feed, title: item.title, isFunding,
  });
  assert.deepEqual(marked, [
    feedRow(skipped, "Daily", false),
    ...firstBatch.map((item, i) => feedRow(item, i === 0 ? "Wire" : "Daily", i < 2)),
    feedRow(tail, "Daily", false),
  ]);
  assert.deepEqual(upserts.map((row) => (row as { nameKey: string }).nameKey), ["acme", "acme"]);
  assert.deepEqual(savedLeads, [{
    companyId: "acme-company", source: "FUNDING", title: "Acme AI raised $4M Seed",
    postUrl: acme.link, score: 50, scoreReason: "Hiring engineers",
  }]);
  assert.deepEqual(savedEvents, [[
    { leadId: "acme-lead", type: "CAPTURED", meta: { feed: "Wire", url: acme.link } },
    { leadId: "acme-lead", type: "SCORED", meta: { fit: 70, stage: "SEED", score: 50 } },
  ]]);
  assert.deepEqual(logs, [
    "feed failed — Offline: feed unavailable",
    "19 items, 18 new, 17 look like funding news -> 3 LLM batch(es)",
    "batch 1/3...", "+  Acme AI  — Seed $4M", "batch 2/3...",
    "LLM batch failed, will retry next run — model unavailable", "batch 3/3...",
  ]);

  // Only the failed batch remains new on the next run, and an expired budget leaves it untouched.
  const writesBefore = marked.length;
  logs.length = 0;
  assert.deepEqual(await ingestFunding({ ...opts, budgetMs: -1 }), { ...feedStats, ...zeroWork, newItems: 8 });
  assert.equal(prompts.length, 3);
  assert.equal(marked.length, writesBefore);
  assert.deepEqual(logs, [
    "feed failed — Offline: feed unavailable",
    "19 items, 8 new, 8 look like funding news -> 1 LLM batch(es)",
    "time budget reached; 8 items left for the next run",
  ]);
  assert.deepEqual(await ingestFunding({ feeds: [feeds[2]], llm, profile }), {
    ...zeroWork, feedsOk: 0, feedsFailed: ["Offline: feed unavailable"], seen: 0,
  });
  assert.equal(lookups.length, 2, "no database lookup when all feeds fail");
});
