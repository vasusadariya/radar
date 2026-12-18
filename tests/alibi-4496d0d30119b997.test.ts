import assert from "node:assert/strict";
import { test } from "node:test";

async function loadLabelEmployment() {
  // The profile module initializes a database pool on import; these tests never query it.
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://localhost:5432/alibi_test";
  try {
    const { labelEmployment } = await import("../src/lib/profile");
    return labelEmployment;
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  }
}

test("labelEmployment maps exact employment codes and preserves all other strings", async () => {
  const labelEmployment = await loadLabelEmployment();
  const cases = [
    ["INTERNSHIP_6M", "6-month internship"],
    ["FULL_TIME", "full-time"],
    ["CONTRACT", "CONTRACT"],
    ["internship_6m", "internship_6m"],
    ["full_time", "full_time"],
    ["FULL_TIME ", "FULL_TIME "],
    ["INTERNSHIP_6M_EXTENDED", "INTERNSHIP_6M_EXTENDED"],
    ["", ""],
  ];

  for (const [input, expected] of cases) {
    assert.equal(labelEmployment(input), expected, `label for ${JSON.stringify(input)}`);
  }
});
