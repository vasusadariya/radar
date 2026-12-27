/**
 * Readers for the job systems MNC careers sites run on. Each one asks the site's
 * own public job-search endpoint (the same one its careers page calls in your
 * browser) for the newest India jobs, then fetches full details for new ones.
 * Verified live on 21 Dec 2026: Workday (Visa), Oracle (JPMorgan), Eightfold (Microsoft).
 */

export type AtsKind = "WORKDAY" | "ORACLE" | "EIGHTFOLD";

export type ListedJob = {
  externalId: string;
  title: string;
  location: string | null;
  url: string;
  postedAt: Date | null;
  /** reader-specific handle used to fetch details */
  ref: string;
};

export type JobDetail = { description: string; postedAt?: Date | null; location?: string | null; url?: string };

export type ListResult = { jobs: ListedJob[]; total: number | null; config: Record<string, unknown> };

const UA = "RadarJobWatcher/1.0 (+https://radar.vasusadariya.dev; personal job alerts)";
const TIMEOUT = 20_000;

async function getJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, {
    ...init,
    headers: { accept: "application/json", "user-agent": UA, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} from ${new URL(url).host}`);
  return res.json();
}

const BLOCK_TAGS = new Set(["br", "/p", "/li", "/div", "/h1", "/h2", "/h3", "/h4", "/h5", "/h6", "/ul", "/ol", "/tr"]);

/** Replaces each HTML tag in one linear pass (no backtracking on broken HTML). */
function stripTags(html: string): string {
  let out = "";
  let i = 0;
  while (i < html.length) {
    const open = html.indexOf("<", i);
    if (open === -1) {
      out += html.slice(i);
      break;
    }
    out += html.slice(i, open);
    const close = html.indexOf(">", open + 1);
    if (close === -1) {
      out += html.slice(open);
      break;
    }
    const name = html.slice(open + 1, close).trim().split(/[\s/>]/, 1)[0].toLowerCase();
    const closing = html[open + 1] === "/" ? `/${html.slice(open + 2, close).trim().split(/[\s>]/, 1)[0].toLowerCase()}` : name;
    if (BLOCK_TAGS.has(closing)) out += "\n";
    else if (closing === "li") out += "• ";
    else out += " ";
    i = close + 1;
  }
  return out;
}

export function htmlToText(html: string): string {
  return stripTags(html)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

// ----------------------------------------------------------------- Workday

type WdFacetValue = { descriptor?: string; id?: string; facetParameter?: string; values?: WdFacetValue[] };
type WdFacet = { facetParameter: string; values?: WdFacetValue[] };
type WdList = {
  total?: number;
  facets?: WdFacet[];
  jobPostings?: { title: string; externalPath: string; locationsText?: string; postedOn?: string; bulletFields?: string[] }[];
};

/** "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" / "Posted 30+ Days Ago" → date */
export function parseWorkdayPostedOn(s: string | undefined, now = new Date()): Date | null {
  if (!s) return null;
  const day = 86_400_000;
  if (/today/i.test(s)) return now;
  if (/yesterday/i.test(s)) return new Date(now.getTime() - day);
  if (!/day/i.test(s)) return null;
  const n = /\d+/.exec(s);
  return n ? new Date(now.getTime() - Number(n[0]) * day) : null;
}

/** Finds the "India" value in Workday's location facets (the parameter name differs between companies). */
export function findWorkdayIndiaFacet(facets: WdFacet[] | undefined): { param: string; id: string } | null {
  // Collect every "India" value, then prefer one under a country filter.
  const hits: { param: string; id: string }[] = [];
  const walk = (param: string, values: WdFacetValue[] | undefined) => {
    for (const v of values ?? []) {
      if (v.values) walk(v.facetParameter ?? param, v.values);
      else if (v.id && v.descriptor?.trim().toLowerCase() === "india") hits.push({ param, id: v.id });
    }
  };
  for (const f of facets ?? []) walk(f.facetParameter, f.values);
  return hits.find((h) => /country/i.test(h.param)) ?? hits[0] ?? null;
}

async function workdayList(cfg: Record<string, unknown>, pages = 2): Promise<ListResult> {
  const { host, tenant, site } = cfg as { host: string; tenant: string; site: string };
  const base = `https://${host}/wday/cxs/${tenant}/${site}`;
  const post = (body: unknown) =>
    getJson(`${base}/jobs`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }) as Promise<WdList>;

  let india = cfg.india as { param: string; id: string } | null | undefined;
  if (india === undefined) {
    const first = await post({ appliedFacets: {}, limit: 1, offset: 0, searchText: "" });
    india = findWorkdayIndiaFacet(first.facets);
  }
  const facets = india ? { [india.param]: [india.id] } : {};
  const jobs: ListedJob[] = [];
  let total: number | null = null;
  for (let p = 0; p < pages; p++) {
    const r = await post({ appliedFacets: facets, limit: 20, offset: p * 20, searchText: "" });
    if (p === 0) total = r.total ?? null; // Workday only reports the total on the first page (later pages say 0)
    for (const j of r.jobPostings ?? []) {
      // Without an India facet, keep only Indian locations.
      if (!india && !/india|bengaluru|bangalore|mumbai|pune|hyderabad|chennai|gurugram|gurgaon|noida/i.test(j.locationsText ?? "")) continue;
      const id = j.bulletFields?.[0] ?? j.externalPath.split("_").pop() ?? j.externalPath;
      jobs.push({
        externalId: id,
        title: j.title,
        location: j.locationsText ?? null,
        url: `https://${host}/${site}${j.externalPath}`,
        postedAt: parseWorkdayPostedOn(j.postedOn),
        ref: j.externalPath,
      });
    }
    if (!r.jobPostings || r.jobPostings.length < 20) break;
  }
  return { jobs, total, config: { ...cfg, india } };
}

async function workdayDetail(cfg: Record<string, unknown>, job: ListedJob): Promise<JobDetail> {
  const { host, tenant, site } = cfg as { host: string; tenant: string; site: string };
  const r = (await getJson(`https://${host}/wday/cxs/${tenant}/${site}${job.ref}`)) as {
    jobPostingInfo?: { jobDescription?: string; startDate?: string; location?: string; externalUrl?: string };
  };
  const i = r.jobPostingInfo ?? {};
  return {
    description: htmlToText(i.jobDescription ?? ""),
    postedAt: i.startDate ? new Date(`${i.startDate}T00:00:00+05:30`) : undefined,
    location: i.location ?? undefined,
    url: i.externalUrl ?? undefined,
  };
}

// ------------------------------------------------------------------ Oracle

type OracleList = {
  items?: {
    TotalJobsCount?: number;
    locationsFacet?: { Id: number; Name: string }[];
    requisitionList?: { Id: string; Title: string; PostedDate?: string; PrimaryLocation?: string }[];
  }[];
};

async function oracleList(cfg: Record<string, unknown>): Promise<ListResult> {
  const { host, site } = cfg as { host: string; site: string };
  const q = (extra: string) =>
    getJson(
      `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations` +
        `&finder=findReqs;siteNumber=${encodeURIComponent(site)},facetsList=LOCATIONS,limit=40,sortBy=POSTING_DATES_DESC${extra}`,
    ) as Promise<OracleList>;

  let indiaId = cfg.indiaId as number | null | undefined;
  let r: OracleList;
  if (indiaId === undefined) {
    r = await q("");
    indiaId = r.items?.[0]?.locationsFacet?.find((l) => l.Name.trim().toLowerCase() === "india")?.Id ?? null;
  }
  r = await q(indiaId ? `,selectedLocationsFacet=${indiaId}` : "");
  const it = r.items?.[0];
  const jobs: ListedJob[] = (it?.requisitionList ?? []).map((j) => ({
    externalId: String(j.Id),
    title: j.Title,
    location: j.PrimaryLocation ?? null,
    url: `https://${(cfg.publicHost as string) ?? host}/hcmUI/CandidateExperience/en/sites/${site}/job/${j.Id}`,
    postedAt: j.PostedDate ? new Date(`${j.PostedDate}T00:00:00+05:30`) : null,
    ref: String(j.Id),
  }));
  return { jobs, total: it?.TotalJobsCount ?? null, config: { ...cfg, indiaId } };
}

async function oracleDetail(cfg: Record<string, unknown>, job: ListedJob): Promise<JobDetail> {
  const { host, site } = cfg as { host: string; site: string };
  const r = (await getJson(
    `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true` +
      `&finder=ById;Id=%22${encodeURIComponent(job.ref)}%22,siteNumber=${encodeURIComponent(site)}`,
  )) as { items?: Record<string, string>[] };
  const x = r.items?.[0] ?? {};
  const parts = [x.ExternalDescriptionStr, x.ExternalResponsibilitiesStr, x.ExternalQualificationsStr].filter(Boolean);
  return { description: htmlToText(parts.join("\n")) };
}

// --------------------------------------------------------------- Eightfold

type EfList = {
  data?: {
    count?: number;
    positions?: { id: number; displayJobId?: string; name: string; locations?: string[]; postedTs?: number; positionUrl?: string }[];
  };
};

async function eightfoldList(cfg: Record<string, unknown>, pages = 2): Promise<ListResult> {
  const { host, domain } = cfg as { host: string; domain: string };
  const jobs: ListedJob[] = [];
  let total: number | null = null;
  for (let p = 0; p < pages; p++) {
    const r = (await getJson(
      `https://${host}/api/pcsx/search?domain=${encodeURIComponent(domain)}&query=&location=India&start=${p * 10}&sort_by=timestamp`,
    )) as EfList;
    total = r.data?.count ?? total;
    const ps = r.data?.positions ?? [];
    for (const j of ps) {
      jobs.push({
        externalId: String(j.displayJobId ?? j.id),
        title: j.name,
        location: (j.locations ?? []).join("; ") || null,
        url: j.positionUrl ? new URL(j.positionUrl, `https://${host}`).toString() : `https://${host}/careers/job/${j.id}`,
        postedAt: j.postedTs ? new Date(j.postedTs * 1000) : null,
        ref: String(j.id),
      });
    }
    if (ps.length < 10) break;
  }
  return { jobs, total, config: cfg };
}

async function eightfoldDetail(cfg: Record<string, unknown>, job: ListedJob): Promise<JobDetail> {
  const { host, domain } = cfg as { host: string; domain: string };
  const r = (await getJson(
    `https://${host}/api/pcsx/position_details?position_id=${encodeURIComponent(job.ref)}&domain=${encodeURIComponent(domain)}&hl=en`,
  )) as { data?: { jobDescription?: string; publicUrl?: string } };
  return { description: htmlToText(r.data?.jobDescription ?? ""), url: r.data?.publicUrl ?? undefined };
}

// ------------------------------------------------------------------ public

export async function listJobs(ats: AtsKind, cfg: Record<string, unknown>): Promise<ListResult> {
  if (ats === "WORKDAY") return workdayList(cfg);
  if (ats === "ORACLE") return oracleList(cfg);
  return eightfoldList(cfg);
}

export async function jobDetail(ats: AtsKind, cfg: Record<string, unknown>, job: ListedJob): Promise<JobDetail> {
  if (ats === "WORKDAY") return workdayDetail(cfg, job);
  if (ats === "ORACLE") return oracleDetail(cfg, job);
  return eightfoldDetail(cfg, job);
}

/**
 * Turns a careers link into a reader config. Direct job-system links are parsed;
 * a branded careers page is fetched and searched for a link to a known job system
 * (following one job page's Apply link if needed).
 */
export function parseAtsUrl(raw: string): { ats: AtsKind; config: Record<string, unknown> } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  const wd = u.host.match(/^([\w-]+)\.(wd\d+)\.myworkdayjobs\.com$/i);
  if (wd) {
    const parts = u.pathname.split("/").filter(Boolean).filter((p) => !/^[a-z]{2}-[A-Z]{2}$/.test(p));
    const site = parts[0];
    if (site && site !== "wday") return { ats: "WORKDAY", config: { host: u.host.toLowerCase(), tenant: wd[1].toLowerCase(), site } };
  }
  const or = u.pathname.match(/\/hcmUI\/CandidateExperience\/[\w-]+\/sites\/([\w-]+)/i);
  if (or && /oraclecloud\.com$/i.test(u.host)) return { ats: "ORACLE", config: { host: u.host.toLowerCase(), site: or[1] } };
  if (/\.eightfold\.ai$/i.test(u.host) || /^apply\.careers\./i.test(u.host)) {
    const domain = u.searchParams.get("domain") ?? u.host.replace(/\.eightfold\.ai$/i, ".com").replace(/^apply\.careers\./i, "");
    return { ats: "EIGHTFOLD", config: { host: u.host.toLowerCase(), domain } };
  }
  return null;
}

const ATS_LINK = /https?:\/\/[^"'\s<>]*(myworkdayjobs\.com|oraclecloud\.com\/hcmUI\/CandidateExperience|\.eightfold\.ai)[^"'\s<>]*/gi;

export async function detectAts(raw: string): Promise<{ ats: AtsKind; config: Record<string, unknown> } | null> {
  const direct = parseAtsUrl(raw);
  if (direct) return direct;
  const fetchHtml = async (url: string) => {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html" }, redirect: "follow", signal: AbortSignal.timeout(TIMEOUT) });
    const final = parseAtsUrl(res.url);
    return { html: await res.text(), final };
  };
  const page = await fetchHtml(raw);
  if (page.final) return page.final;
  for (const m of page.html.matchAll(ATS_LINK)) {
    const hit = parseAtsUrl(m[0].replace(/&amp;/g, "&"));
    if (hit) return hit;
  }
  // Follow one job page and look at its Apply link (branded sites like TalentBrew).
  const base = new URL(raw);
  const jobHref = /href="([^"]*\/jobs?\/[^"]+)"/i.exec(page.html)?.[1];
  if (jobHref) {
    const job = await fetchHtml(new URL(jobHref.replace(/&amp;/g, "&"), base).toString());
    if (job.final) return job.final;
    for (const m of job.html.matchAll(ATS_LINK)) {
      const hit = parseAtsUrl(m[0].replace(/&amp;/g, "&"));
      if (hit) return hit;
    }
  }
  return null;
}
