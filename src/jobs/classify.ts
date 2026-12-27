import { z } from "zod";
import type { llmJson as LlmJsonFn } from "@/lib/llm";

export type Level = "INTERN_6M" | "INTERN" | "FRESHER" | "EXPERIENCED" | "UNKNOWN";
export type Classification = {
  level: Level;
  experienceMin: number | null;
  roleFamily: string;
  fresher: boolean;
  reason: string;
};

export const ROLE_FAMILIES = ["SDE", "Backend", "Frontend", "Full Stack", "AI/ML", "Data", "DevOps/Cloud", "QA", "Security", "Non-tech"] as const;

// ---------------------------------------------------------------- cities

/** Canonical city → patterns. Editable list of cities is stored in alert settings. */
export const CITY_PATTERNS: Record<string, RegExp> = {
  Bengaluru: /bengaluru|bangalore/i,
  Mumbai: /mumbai|navi mumbai|thane|powai/i,
  Hyderabad: /hyderabad|secunderabad/i,
  Chennai: /chennai/i,
  Pune: /pune/i,
  Gandhinagar: /gandhinagar|gift city/i,
  Ahmedabad: /ahmedabad/i,
  Gurugram: /gurugram|gurgaon/i,
  Noida: /noida/i,
  Delhi: /\bdelhi\b/i,
  Kolkata: /kolkata/i,
  Kochi: /kochi|cochin/i,
  Coimbatore: /coimbatore/i,
  Jaipur: /jaipur/i,
  Indore: /indore/i,
  Remote: /\bremote\b/i,
};
export const ALL_CITIES = Object.keys(CITY_PATTERNS);

export function citiesIn(location: string | null | undefined): string[] {
  if (!location) return [];
  return ALL_CITIES.filter((c) => CITY_PATTERNS[c].test(location));
}

// ---------------------------------------------------------------- rules

// Word lists instead of one giant regex: easier to read, edit and keep fast.
const SENIOR_WORDS = new Set(["senior", "sr", "lead", "principal", "staff", "director", "manager", "head", "vp", "avp", "architect", "expert"]);
const SENIOR_PHRASES = ["vice president", "executive director"];
const INTERN_WORDS = new Set(["intern", "internship", "trainee", "apprentice", "coop", "co-op"]);
const FRESHER_WORDS = new Set(["graduate", "fresher", "campus", "analyst", "associate", "junior", "jr"]);
const FRESHER_PHRASES = ["new grad", "entry level", "entry-level", "early career", "engineer i", "engineer 1", "sde i", "sde 1", "sde-1", "sde-i"];

function words(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9-]+/).filter(Boolean);
}
function hasWord(text: string, set: Set<string>): boolean {
  return words(text).some((w) => set.has(w));
}
function hasPhrase(text: string, phrases: string[]): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9-]+/g, " ")} `;
  return phrases.some((p) => t.includes(` ${p} `));
}

const isSenior = (title: string) => hasWord(title, SENIOR_WORDS) || hasPhrase(title, SENIOR_PHRASES);
const isIntern = (title: string) => hasWord(title, INTERN_WORDS);
const isFresherTitle = (title: string) => hasWord(title, FRESHER_WORDS) || hasPhrase(title, FRESHER_PHRASES);

const MONTHS_6 = /\b(?:6|six)[ -]?months?\b/i;
const JAN_JUN = /\b(?:jan|january|jul|july)\b.{0,6}\b(?:jun|june|dec|december)\b/i;
const isSixMonths = (text: string) => MONTHS_6.test(text) || JAN_JUN.test(text);

const EXPERIENCE_CONTEXT = /experien|\bexp\b|\bwork|industry|professional|hands-on|relevant/i;
const NOT_EXPERIENCE = /\b(?:company|firm|founded|history|over|more than)\s?$/i;
const SAYS_FRESHER = /\bfreshers?\b|\b(?:no|zero) (?:prior )?(?:work )?experience\b/i;

/**
 * Minimum years of experience the description asks for, or null if it never says.
 * "0-2 years", "0 to 1 year", "1+ years", "minimum 3 years", "5 years of relevant experience".
 * Finds each "year(s)/yrs" word, then reads the numbers just before it in the same clause.
 */
export function minExperience(text: string): number | null {
  const t = text.replace(/\s+/g, " ");
  const found: number[] = [];
  for (const m of t.matchAll(/\b(?:years?|yrs?)\b/gi)) {
    const at = m.index ?? 0;
    const clause = t.slice(Math.max(0, at - 24), at).split(/[.,;:(]/).pop() ?? "";
    const nums = (clause.match(/\b\d{1,2}\b/g) ?? []).map(Number).filter((n) => n <= 25);
    if (!nums.length) continue;
    const before = t.slice(Math.max(0, at - 70), at);
    const after = t.slice(at, at + 70);
    if (!EXPERIENCE_CONTEXT.test(`${before} ${after}`)) continue;
    const beforeNumber = clause.slice(0, clause.search(/\d/));
    if (NOT_EXPERIENCE.test(beforeNumber) && !/experien/i.test(after)) continue;
    found.push(Math.min(...nums));
  }
  if (SAYS_FRESHER.test(t)) found.push(0);
  return found.length ? Math.min(...found) : null;
}

export function roleFamilyByRules(title: string): string | null {
  const t = title.toLowerCase();
  if (/machine learning|\bml\b|\bai\b|data scien|nlp|llm|genai|gen ai|computer vision|deep learning/.test(t)) return "AI/ML";
  if (/devops|sre|site reliability|cloud|platform engineer|infrastructure/.test(t)) return "DevOps/Cloud";
  if (/full[\s-]*stack/.test(t)) return "Full Stack";
  if (/front[\s-]*end|ui engineer|react|angular/.test(t)) return "Frontend";
  if (/back[\s-]*end|java|golang|\bgo\b|node|python developer|api/.test(t)) return "Backend";
  if (/data engineer|analytics engineer|etl|big data|data analyst/.test(t)) return "Data";
  if (/\bqa\b|quality|test(ing)?\b|sdet/.test(t)) return "QA";
  if (/security|cyber/.test(t)) return "Security";
  if (/software|developer|engineer|sde|programmer|technology/.test(t)) return "SDE";
  if (/sales|marketing|hr\b|human resources|finance|legal|compliance|operations|account|recruit|consult|client|relationship|banking|audit|tax/.test(t)) return "Non-tech";
  return null;
}

/** Fast, free classification. Returns `sure: false` when the AI should take a look. */
export function classifyByRules(title: string, description: string): Classification & { sure: boolean } {
  const exp = minExperience(description);
  const role = roleFamilyByRules(title) ?? "SDE";
  const intern = isIntern(title);
  if (intern) {
    const sixM = isSixMonths(`${title} ${description}`);
    return { level: sixM ? "INTERN_6M" : "INTERN", experienceMin: 0, roleFamily: role, fresher: true, reason: sixM ? "6-month internship" : "internship", sure: true };
  }
  if (isSenior(title)) {
    return { level: "EXPERIENCED", experienceMin: exp, roleFamily: role, fresher: false, reason: "senior title", sure: true };
  }
  if (exp !== null) {
    const fresher = exp === 0;
    return {
      level: fresher ? "FRESHER" : "EXPERIENCED",
      experienceMin: exp,
      roleFamily: role,
      fresher,
      reason: fresher ? "asks for 0 years" : `asks for ${exp}+ years`,
      sure: true,
    };
  }
  if (isFresherTitle(title)) {
    return { level: "FRESHER", experienceMin: null, roleFamily: role, fresher: true, reason: "entry-level title, no experience stated", sure: false };
  }
  return { level: "UNKNOWN", experienceMin: null, roleFamily: role, fresher: false, reason: "no experience stated", sure: false };
}

// ---------------------------------------------------------------- AI fallback

const AiSchema = z.object({
  experienceMin: z.number().int().min(0).max(30).nullable(),
  level: z.enum(["INTERN_6M", "INTERN", "FRESHER", "EXPERIENCED"]),
  roleFamily: z.enum(ROLE_FAMILIES),
  reason: z.string(),
});

function withoutSure(r: Classification & { sure: boolean }): Classification {
  return { level: r.level, experienceMin: r.experienceMin, roleFamily: r.roleFamily, fresher: r.fresher, reason: r.reason };
}

export async function classifyJob(
  title: string,
  description: string,
  llm?: typeof LlmJsonFn,
): Promise<Classification> {
  const rules = classifyByRules(title, description);
  if (rules.sure || !llm || description.length < 80) return withoutSure(rules);
  try {
    const r = await llm(
      `You label job postings for a fresher (0 years experience, graduating 2027) job-alert app.\n` +
        `Return JSON: experienceMin = minimum years of work experience required (0 if open to fresh graduates/new grads/campus hires; null if truly unknown);\n` +
        `level = INTERN_6M (internship of ~6 months), INTERN (other internship), FRESHER (full-time role open to 0 years), or EXPERIENCED;\n` +
        `roleFamily = closest of ${ROLE_FAMILIES.join(", ")}; reason = under 12 words.\n\n` +
        `Title: ${title}\n\nDescription:\n${description.slice(0, 6000)}`,
      AiSchema,
    );
    const fresher = r.level !== "EXPERIENCED" && (r.experienceMin === null || r.experienceMin === 0);
    return { level: r.level, experienceMin: r.experienceMin, roleFamily: r.roleFamily, fresher, reason: `AI: ${r.reason}` };
  } catch {
    return withoutSure(rules);
  }
}
