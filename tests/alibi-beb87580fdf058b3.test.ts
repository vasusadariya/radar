import assert from "node:assert/strict";
import { test } from "node:test";
import { pickTeamPages } from "../src/lib/web";

test("pickTeamPages ranks team paths above careers and jobs and keeps the original URLs", () => {
  const careers = "https://acme.example/careers/openings";
  const jobs = "https://acme.example/search?category=JOBS";
  const about = "https://acme.example/company/ABOUT-US/?ref=home#bio";
  const team = "https://acme.example/team?ref=jobs";
  const page = {
    url: "https://acme.example/",
    title: "",
    text: "",
    emails: [],
    links: [
      careers,
      jobs,
      "https://acme.example/blog?next=/team",
      "https://acme.example/team/events",
      about,
      team,
    ],
  };

  assert.deepEqual(pickTeamPages(page, page.links.length), [about, team, careers, jobs]);
  assert.deepEqual(pickTeamPages(page), [about, team]);
});
