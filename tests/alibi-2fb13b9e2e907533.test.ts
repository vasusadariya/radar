import assert from "node:assert/strict";
import { test } from "node:test";

test("parseAgeHours returns ages from relative labels or an exact timestamp", async (t) => {
  // The capture module initializes the DB pool on import; parsing never queries it.
  const previousUrl = process.env.DATABASE_URL;
  if (!previousUrl) {
    process.env.DATABASE_URL = "postgresql://unused@localhost/unused";
    t.after(() => {
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    });
  }
  const { parseAgeHours } = await import("../src/lib/capture");
  const now = new Date("2026-12-18T12:00:00Z");

  await t.test("converts relative units using the first complete age token", () => {
    const cases = [
      ["3h", 3],
      ["  • 12·HOURS AGO • EDITED  ", 12],
      ["7 hrs ago", 7],
      ["2dEdited", 48],
      ["Posted 3 days ago, reposted 1h ago", 72],
      ["2•w", 336],
      ["3 weeks ago", 504],
      ["5m", 0],
      ["59 minutes ago", 0],
      ["1mo", 720],
      ["2 months ago", 1440],
      ["2y", 17520],
      ["3 years ago", 26280],
    ] as const;
    for (const [timeText, expected] of cases) {
      assert.equal(parseAgeHours(timeText, "", now), expected, timeText);
    }
  });

  await t.test("distinguishes immediate, missing, and unrecognized labels", () => {
    assert.equal(parseAgeHours(" • JUST NOW · Edited ", "", now), 0);
    assert.equal(parseAgeHours("Now", "", now), 0);
    assert.equal(parseAgeHours(" • Edited · ", "", now), null);
    assert.equal(parseAgeHours("Unknown", "", now), null);
    assert.equal(parseAgeHours("15", "", now), null);
    assert.equal(parseAgeHours("4hourglass", "", now), null);
    assert.equal(parseAgeHours("4hourglass, 6h ago", "", now), 6);
  });

  await t.test("prefers valid timestamps, rounds elapsed hours, and clamps future ages", () => {
    const postedAt = "2026-12-18T04:30:00-05:00";
    assert.equal(parseAgeHours("2d", postedAt, now), 3);
    assert.equal(parseAgeHours("2d", postedAt, new Date("2026-12-18T11:29:59Z")), 2);
    assert.equal(parseAgeHours("2d", "2026-12-18T15:00:00Z", now), 0);
    assert.equal(parseAgeHours("", "2026-12-18T12:00:00Z", now), 0);
    assert.equal(parseAgeHours("2d", "not a timestamp", now), 48);
    assert.equal(parseAgeHours("", "not a timestamp", now), null);
  });
});
