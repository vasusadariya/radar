import { test } from "node:test";
import assert from "node:assert/strict";
import { citiesIn, classifyByRules, minExperience, roleFamilyByRules } from "../src/jobs/classify";
import { findWorkdayIndiaFacet, jobDetail, listJobs, parseAtsUrl, parseWorkdayPostedOn } from "../src/jobs/readers";
import { DEFAULT_ALERTS, isQuietHour, matches } from "../src/jobs/rules";

test("minExperience reads the years a description asks for", () => {
  assert.equal(minExperience("Bachelor's degree with 5 years of relevant work experience."), 5);
  assert.equal(minExperience("Experience: 0-2 years in software development"), 0);
  assert.equal(minExperience("We need 3+ years of hands-on experience with Java, and 1 year of AWS experience"), 1);
  assert.equal(minExperience("Open to freshers. Strong DSA."), 0);
  assert.equal(minExperience("Founded over 60 years ago, Visa is a leader"), null);
  assert.equal(minExperience("Great team, great benefits."), null);
});

test("classifyByRules sorts titles and descriptions", () => {
  assert.equal(classifyByRules("Software Engineer Intern (6 months)", "").level, "INTERN_6M");
  assert.equal(classifyByRules("Summer Analyst Intern", "10-week program").level, "INTERN");
  const sr = classifyByRules("Sr. Director; Software Engineering-Mainframe Skills", "");
  assert.equal(sr.level, "EXPERIENCED");
  assert.equal(sr.fresher, false);
  const f = classifyByRules("Software Engineer", "Minimum qualifications: 0-1 years of experience");
  assert.equal(f.fresher, true);
  assert.equal(f.experienceMin, 0);
  const exp = classifyByRules("Software Engineer III - Salesforce Marketing Cloud", "4+ years of relevant experience");
  assert.equal(exp.fresher, false);
  const unsure = classifyByRules("Analyst, Client Success (Payments)", "Help clients succeed.");
  assert.equal(unsure.sure, false);
  assert.equal(unsure.fresher, true);
});

test("role families and cities", () => {
  assert.equal(roleFamilyByRules("Machine Learning Engineer"), "AI/ML");
  assert.equal(roleFamilyByRules("Backend Developer - Java"), "Backend");
  assert.equal(roleFamilyByRules("Associate, Software Engineer"), "SDE");
  assert.equal(roleFamilyByRules("Client Relationship Analyst"), "Non-tech");
  assert.deepEqual(citiesIn("IN - Bengaluru, India"), ["Bengaluru"]);
  assert.deepEqual(citiesIn("India, Haryana, Gurgaon; India, Telangana, Hyderabad"), ["Hyderabad", "Gurugram"]);
  assert.deepEqual(citiesIn("GIFT City, Gandhinagar"), ["Gandhinagar"]);
});

test("alert matching and quiet hours", () => {
  const job = { fresher: true, level: "FRESHER", roleFamily: "SDE", cities: ["Pune"] };
  assert.equal(matches(job, DEFAULT_ALERTS), true);
  assert.equal(matches({ ...job, cities: ["Kochi"] }, DEFAULT_ALERTS), false);
  assert.equal(matches({ ...job, roleFamily: "Non-tech" }, DEFAULT_ALERTS), false);
  assert.equal(matches({ ...job, fresher: false }, DEFAULT_ALERTS), false);
  assert.equal(matches({ ...job, level: "INTERN_6M" }, DEFAULT_ALERTS), true);
  // 02:00 IST = 20:30 UTC previous day → quiet (00–07)
  assert.equal(isQuietHour(DEFAULT_ALERTS, new Date("2026-12-21T20:30:00Z")), true);
  assert.equal(isQuietHour(DEFAULT_ALERTS, new Date("2026-12-21T06:30:00Z")), false); // 12:00 IST
});

test("parseAtsUrl reads job-system links (formats verified live)", () => {
  assert.deepEqual(parseAtsUrl("https://visa.wd5.myworkdayjobs.com/Visa"), {
    ats: "WORKDAY",
    config: { host: "visa.wd5.myworkdayjobs.com", tenant: "visa", site: "Visa" },
  });
  assert.deepEqual(parseAtsUrl("https://blackrock.wd1.myworkdayjobs.com/en-US/BlackRock_Professional/job/New-York-NY/Associate_R123"), {
    ats: "WORKDAY",
    config: { host: "blackrock.wd1.myworkdayjobs.com", tenant: "blackrock", site: "BlackRock_Professional" },
  });
  assert.deepEqual(parseAtsUrl("https://jpmc.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1001/jobs"), {
    ats: "ORACLE",
    config: { host: "jpmc.fa.oraclecloud.com", site: "CX_1001" },
  });
  assert.equal(parseAtsUrl("https://apply.careers.microsoft.com/careers")?.ats, "EIGHTFOLD");
  assert.equal(parseAtsUrl("https://careers.blackrock.com/search-jobs"), null);
});

test("Workday helpers", () => {
  const now = new Date("2026-12-21T10:00:00Z");
  assert.equal(parseWorkdayPostedOn("Posted Today", now)?.toISOString(), now.toISOString());
  assert.equal(parseWorkdayPostedOn("Posted 3 Days Ago", now)?.toISOString(), "2026-12-18T10:00:00.000Z");
  assert.equal(parseWorkdayPostedOn("Posted 30+ Days Ago", now)?.toISOString(), "2026-11-21T10:00:00.000Z");
  const facets = [
    { facetParameter: "remoteType", values: [{ descriptor: "Hybrid", id: "h" }] },
    {
      facetParameter: "locationMainGroup",
      values: [
        { descriptor: "Location Country", facetParameter: "locationCountry", values: [{ descriptor: "India", id: "IN1" }, { descriptor: "Poland", id: "PL1" }] },
        { descriptor: "Locations", facetParameter: "locations", values: [{ descriptor: "IN - Bengaluru, India", id: "BLR" }] },
      ],
    },
  ];
  assert.deepEqual(findWorkdayIndiaFacet(facets), { param: "locationCountry", id: "IN1" });
});

// ---- readers against recorded response shapes (fetch is stubbed) ----

function stubFetch(routes: [RegExp, unknown][]) {
  const calls: { url: string; body?: string }[] = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body as string | undefined });
    const hit = routes.find(([re]) => re.test(url));
    if (!hit) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(hit[1]), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = orig) };
}

test("Workday reader: discovers India filter, lists newest, reads details", async () => {
  const s = stubFetch([
    [/\/jobs$/, {
      total: 100,
      facets: [{ facetParameter: "locationMainGroup", values: [{ descriptor: "Location Country", facetParameter: "locationCountry", values: [{ descriptor: "India", id: "IND" }] }] }],
      jobPostings: [
        { title: "Software Engineer", externalPath: "/job/IN---Bengaluru-India/Software-Engineer_REF1W", locationsText: "IN - Bengaluru, India", postedOn: "Posted Today", bulletFields: ["REF1W"] },
      ],
    }],
    [/\/job\/IN---Bengaluru/, { jobPostingInfo: { jobDescription: "<p>0-2 years of experience</p>", startDate: "2026-12-21", location: "IN - Bengaluru, India", externalUrl: "https://visa.wd5.myworkdayjobs.com/Visa/job/x_REF1W" } }],
  ]);
  try {
    const cfg = { host: "visa.wd5.myworkdayjobs.com", tenant: "visa", site: "Visa" };
    const r = await listJobs("WORKDAY", cfg);
    assert.equal(r.total, 100);
    assert.deepEqual(r.config.india, { param: "locationCountry", id: "IND" });
    assert.equal(r.jobs[0].externalId, "REF1W");
    assert.match(s.calls[1].body ?? "", /"locationCountry":\["IND"\]/);
    const d = await jobDetail("WORKDAY", cfg, r.jobs[0]);
    assert.equal(d.description, "0-2 years of experience");
    assert.equal(d.url, "https://visa.wd5.myworkdayjobs.com/Visa/job/x_REF1W");
  } finally {
    s.restore();
  }
});

test("Oracle reader: India facet + newest first + job link", async () => {
  const s = stubFetch([
    [/recruitingCEJobRequisitions\?/, {
      items: [{ TotalJobsCount: 255, locationsFacet: [{ Id: 300000000289360, Name: "India" }], requisitionList: [{ Id: "210773697", Title: "Quant Analytics Associate - Cards", PostedDate: "2026-12-21", PrimaryLocation: "Bengaluru, Karnataka, India" }] }],
    }],
    [/recruitingCEJobRequisitionDetails/, { items: [{ ExternalDescriptionStr: "<p>Graduates welcome.</p>", ExternalQualificationsStr: "<li>0-1 years of experience</li>" }] }],
  ]);
  try {
    const cfg = { host: "jpmc.fa.oraclecloud.com", site: "CX_1001" };
    const r = await listJobs("ORACLE", cfg);
    assert.equal(r.config.indiaId, 300000000289360);
    assert.match(s.calls[1].url, /selectedLocationsFacet=300000000289360/);
    assert.match(s.calls[1].url, /sortBy=POSTING_DATES_DESC/);
    assert.equal(r.jobs[0].url, "https://jpmc.fa.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1001/job/210773697");
    const d = await jobDetail("ORACLE", cfg, r.jobs[0]);
    assert.match(d.description, /0-1 years/);
  } finally {
    s.restore();
  }
});

test("Eightfold reader: India, newest first", async () => {
  const s = stubFetch([
    [/pcsx\/search/, { data: { count: 183, positions: [{ id: 1970393557139128, displayJobId: "200071476", name: "Software Engineer", locations: ["India, Karnataka, Bangalore"], postedTs: 1766300000, positionUrl: "/careers/job/1970393557139128" }] } }],
    [/position_details/, { data: { jobDescription: "<p>New graduates</p>", publicUrl: "https://jobs.careers.microsoft.com/global/en/job/200071476" } }],
  ]);
  try {
    const cfg = { host: "apply.careers.microsoft.com", domain: "microsoft.com" };
    const r = await listJobs("EIGHTFOLD", cfg);
    assert.equal(r.total, 183);
    assert.match(s.calls[0].url, /location=India/);
    assert.match(s.calls[0].url, /sort_by=timestamp/);
    assert.equal(r.jobs[0].externalId, "200071476");
    assert.equal(r.jobs[0].url, "https://apply.careers.microsoft.com/careers/job/1970393557139128");
    const d = await jobDetail("EIGHTFOLD", cfg, r.jobs[0]);
    assert.equal(d.url, "https://jobs.careers.microsoft.com/global/en/job/200071476");
  } finally {
    s.restore();
  }
});

test("Workday reader keeps the first page's total (page 2 reports 0)", async () => {
  const page = (offset: number) => ({
    total: offset === 0 ? 102 : 0,
    jobPostings: Array.from({ length: 20 }, (_, i) => ({
      title: `Job ${offset + i}`,
      externalPath: `/job/IN---Pune-India/Job_REF${offset + i}`,
      locationsText: "IN - Pune, India",
      postedOn: "Posted Today",
      bulletFields: [`REF${offset + i}`],
    })),
  });
  const orig = globalThis.fetch;
  globalThis.fetch = (async (_input: string | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { offset: number };
    return new Response(JSON.stringify(page(body.offset)), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const r = await listJobs("WORKDAY", { host: "visa.wd5.myworkdayjobs.com", tenant: "visa", site: "Visa", india: { param: "locationCountry", id: "IND" } });
    assert.equal(r.total, 102);
    assert.equal(r.jobs.length, 40);
  } finally {
    globalThis.fetch = orig;
  }
});
