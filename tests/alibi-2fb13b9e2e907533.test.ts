import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAgeHours } from "../src/lib/capture";

test("parseAgeHours with postedAt date", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const posted = "2026-06-01T09:00:00Z";
  assert.equal(parseAgeHours("", posted, now), 3);
});

test("parseAgeHours with various timeText formats and mixed case", () => {
  assert.equal(parseAgeHours("3h", ""), 3);
  assert.equal(parseAgeHours("  3  HOURS  AGO  ", ""), 3);
  assert.equal(parseAgeHours("1d", ""), 24);
  assert.equal(parseAgeHours("2w", ""), 24 * 7 * 2);
  assert.equal(parseAgeHours("5m", ""), 0);
  assert.equal(parseAgeHours("1mo", ""), 24 * 30);
  assert.equal(parseAgeHours("1y", ""), 24 * 365);
  assert.equal(parseAgeHours("just now", ""), 0);
  assert.equal(parseAgeHours("now", ""), 0);
  assert.equal(parseAgeHours("edited • 2h •", ""), 2);
  assert.equal(parseAgeHours("• 1d ·", ""), 24);
});

test("parseAgeHours returns null on empty or unparseable input", () => {
  assert.equal(parseAgeHours("", ""), null);
  assert.equal(parseAgeHours("   ", ""), null);
  assert.equal(parseAgeHours("unknown time", ""), null);
});
