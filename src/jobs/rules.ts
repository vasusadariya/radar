import { ALL_CITIES } from "./classify";

export type AlertSettings = {
  cities: string[];
  levels: ("INTERN_6M" | "INTERN" | "FRESHER")[];
  roles: string[]; // role families; empty = any tech role
  quietStart: number; // hour, IST
  quietEnd: number;
  telegram: boolean;
  push: boolean;
};

export const DEFAULT_ALERTS: AlertSettings = {
  cities: ALL_CITIES.filter((c) => !["Kochi", "Coimbatore", "Jaipur", "Indore"].includes(c)),
  levels: ["INTERN_6M", "FRESHER"],
  roles: ["SDE", "Backend", "Full Stack", "AI/ML", "Frontend", "Data", "DevOps/Cloud"],
  quietStart: 0,
  quietEnd: 7,
  telegram: true,
  push: true,
};

/** Does this job deserve an alert under the user's rules? */
export function matches(
  job: { fresher: boolean | null; level: string; roleFamily: string | null; cities: string[] },
  a: AlertSettings,
): boolean {
  if (!job.fresher) return false;
  if (!a.levels.includes(job.level as AlertSettings["levels"][number])) {
    // A fresher-friendly role with an unknown level still counts as a fresher full-time role.
    if (!(job.level === "UNKNOWN" && a.levels.includes("FRESHER"))) return false;
  }
  if (a.roles.length && job.roleFamily && !a.roles.includes(job.roleFamily)) return false;
  if (a.cities.length && !job.cities.some((c) => a.cities.includes(c))) return false;
  return true;
}

export function isQuietHour(a: AlertSettings, now = new Date()): boolean {
  const h = new Date(now.getTime() + 330 * 60_000).getUTCHours(); // IST
  if (a.quietStart === a.quietEnd) return false;
  return a.quietStart < a.quietEnd ? h >= a.quietStart && h < a.quietEnd : h >= a.quietStart || h < a.quietEnd;
}
