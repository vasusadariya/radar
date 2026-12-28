import { test } from "node:test";
import assert from "node:assert/strict";
import { dueReminders } from "../src/tracking/due";
import { mailQuery, KIND_TO_STATUS } from "../src/tracking/mail-rules";
import { STAGE_RANK, TRACK_STAGES } from "../src/lib/statuses";

const now = new Date("2026-12-28T06:00:00Z"); // 11:30 IST
const base = { title: "Associate Software Engineer", nextStep: null, appliedAt: null, lastActivityAt: null, updatedAt: now };

test("reminders: test deadline and interview within a day", () => {
  const r = dueReminders(
    [
      { ...base, id: "a", status: "ONLINE_TEST", company: "Visa", nextStep: "HackerRank test", nextStepAt: new Date(now.getTime() + 20 * 3_600_000) },
      { ...base, id: "b", status: "INTERVIEW", company: "Citi", nextStep: "Round 1", nextStepAt: new Date(now.getTime() + 3 * 3_600_000) },
      { ...base, id: "c", status: "INTERVIEW", company: "Adobe", nextStepAt: new Date(now.getTime() + 3 * 86_400_000) }, // too far
      { ...base, id: "d", status: "ONLINE_TEST", company: "Old", nextStepAt: new Date(now.getTime() - 3_600_000) }, // past
    ],
    now,
  );
  assert.deepEqual(r.map((x) => `${x.leadId}:${x.kind}`), ["a:test_due", "b:interview_soon"]);
  assert.match(r[0].title, /Visa: online test due/);
  assert.match(r[1].title, /Citi: Round 1/);
});

test("reminders: apply after a referral, and ghosting after 21 days", () => {
  const r = dueReminders(
    [
      { ...base, id: "ref", status: "REFERRED", company: "BlackRock", nextStepAt: null, lastActivityAt: new Date(now.getTime() - 13 * 3_600_000) },
      { ...base, id: "fresh", status: "REFERRED", company: "Visa", nextStepAt: null, lastActivityAt: new Date(now.getTime() - 2 * 3_600_000) },
      { ...base, id: "ghost", status: "APPLIED", company: "NatWest", nextStepAt: null, appliedAt: new Date(now.getTime() - 22 * 86_400_000), lastActivityAt: new Date(now.getTime() - 22 * 86_400_000) },
      { ...base, id: "recent", status: "APPLIED", company: "Barclays", nextStepAt: null, appliedAt: new Date(now.getTime() - 5 * 86_400_000), lastActivityAt: new Date(now.getTime() - 5 * 86_400_000) },
    ],
    now,
  );
  assert.deepEqual(r.map((x) => `${x.leadId}:${x.kind}`), ["ref:apply_with_referral", "ghost:maybe_ghosted"]);
});

test("stages: MNC track order and email stage mapping", () => {
  assert.deepEqual(TRACK_STAGES.MNC.slice(0, 6), ["NEW", "REFERRAL_ASKED", "REFERRED", "APPLIED", "ONLINE_TEST", "INTERVIEW"]);
  assert.ok(STAGE_RANK.INTERVIEW > STAGE_RANK.ONLINE_TEST && STAGE_RANK.ONLINE_TEST > STAGE_RANK.APPLIED);
  assert.equal(KIND_TO_STATUS.ONLINE_TEST, "ONLINE_TEST");
  assert.equal(KIND_TO_STATUS.OTHER, undefined);
});

test("mail query looks at job systems and application subjects only", () => {
  const q = mailQuery(3);
  assert.match(q, /newer_than:3d/);
  assert.match(q, /myworkdayjobs\.com/);
  assert.match(q, /hackerrank\.com/);
  assert.match(q, /"thank you for applying"/);
  assert.match(q, /-from:me/);
});
