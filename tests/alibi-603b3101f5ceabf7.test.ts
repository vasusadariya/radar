import assert from "node:assert/strict";
import { test } from "node:test";
import type { Profile } from "../src/db/schema";

const blankProfile: Profile = {
  id: "me",
  fullName: "",
  headline: "",
  bio: "",
  proofPoints: "",
  targetRoles: [],
  primaryRole: "",
  employmentTypes: [],
  leadWith: "",
  earliestStart: "",
  locations: "",
  remoteOk: false,
  stages: [],
  skipSectors: "",
  stackStrengths: "",
  compFloor: "",
  githubUrl: "",
  portfolioUrl: "",
  linkedinUrl: "",
  emailTone: "",
  exampleEmails: "",
  updatedAt: new Date("2026-12-18T12:00:00Z"),
};

const cases: { name: string; fields: Partial<Profile>; expected: string }[] = [
  {
    name: "formats a populated profile in prompt order without exposing the compensation floor",
    fields: {
      fullName: "Sam Rivera",
      headline: "Final-year engineering student",
      targetRoles: ["Backend Engineer", "AI Engineer", "Full-stack Engineer"],
      primaryRole: "AI Engineer",
      employmentTypes: ["INTERNSHIP_6M", "FULL_TIME", "CONTRACT"],
      leadWith: "Backend projects",
      earliestStart: "January 2027",
      locations: "Toronto, Montréal",
      remoteOk: true,
      stages: ["SEED", "SERIES_A"],
      skipSectors: "Gambling",
      stackStrengths: "TypeScript, Postgres",
      bio: "I build tools for small teams.",
      compFloor: "CAD 95,000",
    },
    expected: [
      "Name: Sam Rivera",
      "Headline: Final-year engineering student",
      "Target roles: Backend Engineer, AI Engineer, Full-stack Engineer (primary: AI Engineer)",
      "Looking for: 6-month internship and full-time and CONTRACT",
      "Pitching preference: Backend projects",
      "Earliest start: January 2027",
      "Locations: Toronto, Montréal (remote OK)",
      "Preferred company stages: SEED, SERIES_A",
      "Sectors to skip: Gambling",
      "Stack strengths: TypeScript, Postgres",
      "Bio: I build tools for small teams.",
    ].join("\n"),
  },
  {
    name: "omits the primary suffix when no primary role is set",
    fields: { targetRoles: ["Platform Engineer", "Data Engineer"] },
    expected: "Target roles: Platform Engineer, Data Engineer",
  },
  {
    name: "omits the roles line when a primary role is set but the target list is empty",
    fields: { primaryRole: "Platform Engineer", locations: "Toronto" },
    expected: "Locations: Toronto",
  },
  {
    name: "uses any location when only remote work is specified",
    fields: { remoteOk: true },
    expected: "Locations: any (remote OK)",
  },
  {
    name: "uses the fallback when no prompt fields are filled in",
    fields: { compFloor: "CAD 95,000" },
    expected: "Profile not filled in yet. Assume a final-year engineering student seeking backend / AI / full-stack SDE roles (6-month internship or full-time).",
  },
];

test("profileForPrompt produces the exact prompt text", async (t) => {
  // Importing the profile module initializes the DB pool, but formatting never queries it.
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    process.env.DATABASE_URL = "postgresql://unused";
    t.after(() => {
      if (databaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = databaseUrl;
    });
  }
  const { profileForPrompt } = await import("../src/lib/profile");

  for (const { name, fields, expected } of cases) {
    await t.test(name, () => {
      assert.equal(profileForPrompt({ ...blankProfile, ...fields }), expected);
    });
  }
});