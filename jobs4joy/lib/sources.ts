// Live job providers. Every job returned here comes from a real, current listing.
// - Adzuna (API key): Houston-area searches plus remote keyword searches across the US.
// - Himalayas (no key): remote jobs open to US candidates.
// - Jobicy (no key): remote jobs open to US candidates.
// Remote-only providers ask for attribution and for Apply links to point at their listing URL,
// which is why each job keeps its provider `source` and original `url`.
import { profile } from "../public/profile.js";
import { isHoustonArea } from "../public/match.js";

export type Job = {
  id: string;
  source: string;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  min: number;
  max: number;
  estimated: boolean;
  date: string;
  url: string;
  description: string;
};

export type SourceResult = { source: string; ok: boolean; count: number; error?: string };

const TIMEOUT = 9000;
const MAX_AGE_DAYS = 21;
const UA = "Jobs4Joy/1.0 (personal job radar)";

// Titles that are clearly out of range for an early-career candidate.
const EXCLUDE_TITLE = /\b(senior|sr\.?|principal|director|lead|manager|architect|staff|vp|vice president|head of|chief|intern|internship)\b/i;
const NOT_REMOTE = /\b(not remote|no remote|non-remote|on-?site only|hybrid only)\b/i;
const REMOTE = /\b(remote|work from home|wfh|telecommute|telework)\b/i;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export function cleanText(html: unknown, max = 1500): string {
  const text = String(html ?? "")
    .replace(/<(br|\/p|\/li|\/h\d)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (entities[k]) return entities[k];
      if (k.startsWith("#x")) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
      if (k.startsWith("#")) return String.fromCodePoint(parseInt(k.slice(1), 10) || 32);
      return m;
    })
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

// Convert provider salary figures to an annual USD amount.
export function annual(value: unknown, period?: string | null): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const p = String(period || "").toLowerCase();
  if (p.startsWith("hour") || (!p && n < 300)) return Math.round(n * 2080);
  if (p.startsWith("day")) return Math.round(n * 260);
  if (p.startsWith("week")) return Math.round(n * 52);
  if (p.startsWith("month") || (!p && n < 20000)) return Math.round(n * 12);
  return Math.round(n);
}

function isoDate(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const n = Number(value);
  const d = Number.isFinite(n) && n > 1e9 ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(value));
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

const fresh = (date: string) => !date || Date.now() - Date.parse(date) <= MAX_AGE_DAYS * 86400000;

function keep(job: Job): boolean {
  if (!job.title || !job.url || !/^https:\/\//i.test(job.url)) return false;
  if (EXCLUDE_TITLE.test(job.title)) return false;
  if (!fresh(job.date)) return false;
  return job.remote || isHoustonArea(job.location);
}

async function getJson(url: URL | string): Promise<any> {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok) throw Error("HTTP " + res.status);
  return res.json();
}

async function settle<T>(tasks: (() => Promise<T[]>)[]): Promise<{ items: T[]; failures: string[]; total: number }> {
  const out = await Promise.allSettled(tasks.map((t) => t()));
  const items: T[] = [];
  const failures: string[] = [];
  for (const r of out) {
    if (r.status === "fulfilled") items.push(...r.value);
    else failures.push(String((r.reason as Error)?.message || r.reason));
  }
  return { items, failures, total: out.length };
}

/* ---------------- Adzuna ---------------- */
async function adzuna(): Promise<Job[]> {
  const id = process.env.ADZUNA_APP_ID, key = process.env.ADZUNA_APP_KEY;
  if (!id || !key) throw Error("Adzuna credentials are not configured");
  const queries = [
    ...profile.searches.houston.map((what: string) => ({ what, where: "Houston, TX", distance: "50", results_per_page: "50" })),
    ...profile.searches.remote.slice(0, 4).map((what: string) => ({ what: what + " remote", results_per_page: "50" })),
  ];
  const { items, failures, total } = await settle(
    queries.map((q) => async () => {
      const url = new URL("https://api.adzuna.com/v1/api/jobs/us/search/1");
      url.search = new URLSearchParams({ app_id: id, app_key: key, max_days_old: "14", sort_by: "date", ...q }).toString();
      const data = await getJson(url);
      return (data.results || []).flatMap((j: any): Job[] => {
        if (j.contract_time === "part_time") return [];
        const title = cleanText(j.title, 200);
        const description = cleanText(j.description);
        const location = cleanText(j.location?.display_name || "United States", 120);
        const remote = REMOTE.test(title + " " + location + " " + description) && !NOT_REMOTE.test(description);
        if (!q.where && !remote) return [];
        return [{
          id: "adzuna:" + j.id,
          source: "Adzuna",
          title,
          company: cleanText(j.company?.display_name || "Company not listed", 120),
          location: remote && !q.where ? "Remote · US" : location,
          remote,
          min: Math.round(Number(j.salary_min) || 0),
          max: Math.round(Number(j.salary_max) || 0),
          estimated: String(j.salary_is_predicted) === "1",
          date: isoDate(j.created),
          url: String(j.redirect_url || ""),
          description,
        }];
      });
    }),
  );
  if (!items.length && failures.length === total) throw Error(failures[0] || "No results");
  return items;
}

/* ---------------- Himalayas ---------------- */
async function himalayas(): Promise<Job[]> {
  const { items, failures, total } = await settle(
    profile.searches.remote.map((q: string) => async () => {
      const url = new URL("https://himalayas.app/jobs/api/search");
      url.search = new URLSearchParams({ q, country: "US" }).toString();
      const data = await getJson(url);
      return (data.jobs || []).flatMap((j: any): Job[] => {
        const where: string[] = Array.isArray(j.locationRestrictions) ? j.locationRestrictions : [];
        if (where.length && !where.some((w) => /united states|usa|americas|north america/i.test(String(w)))) return [];
        if (/part.time|intern/i.test(String(j.employmentType || ""))) return [];
        const usd = !j.currency || String(j.currency).toUpperCase() === "USD";
        return [{
          id: "himalayas:" + String(j.guid || j.applicationLink),
          source: "Himalayas",
          title: cleanText(j.title, 200),
          company: cleanText(j.companyName || "Company not listed", 120),
          location: where.length ? "Remote · " + where.slice(0, 2).join(", ") : "Remote · Worldwide",
          remote: true,
          min: usd ? annual(j.minSalary, j.salaryPeriod) : 0,
          max: usd ? annual(j.maxSalary, j.salaryPeriod) : 0,
          estimated: false,
          date: isoDate(j.pubDate),
          url: String(j.applicationLink || ""),
          description: cleanText(j.description || j.excerpt),
        }];
      });
    }),
  );
  if (!items.length && failures.length === total) throw Error(failures[0] || "No results");
  return items;
}

/* ---------------- Jobicy ---------------- */
async function jobicy(): Promise<Job[]> {
  const tags = ["analyst", "business analyst", "operations", "implementation"];
  const { items, failures, total } = await settle(
    tags.map((tag) => async () => {
      const url = new URL("https://jobicy.com/api/v2/remote-jobs");
      url.search = new URLSearchParams({ count: "50", geo: "usa", tag }).toString();
      const data = await getJson(url);
      return (data.jobs || []).flatMap((j: any): Job[] => {
        const types = ([] as string[]).concat(j.jobType || []).join(" ");
        if (/part|intern/i.test(types)) return [];
        const usd = !j.salaryCurrency || String(j.salaryCurrency).toUpperCase() === "USD";
        return [{
          id: "jobicy:" + j.id,
          source: "Jobicy",
          title: cleanText(j.jobTitle, 200),
          company: cleanText(j.companyName || "Company not listed", 120),
          location: "Remote · " + cleanText(j.jobGeo || "USA", 60),
          remote: true,
          min: usd ? annual(j.salaryMin, j.salaryPeriod) : 0,
          max: usd ? annual(j.salaryMax, j.salaryPeriod) : 0,
          estimated: false,
          date: isoDate(j.pubDate),
          url: String(j.url || ""),
          description: cleanText(j.jobDescription || j.jobExcerpt),
        }];
      });
    }),
  );
  if (!items.length && failures.length === total) throw Error(failures[0] || "No results");
  return items;
}

const PROVIDERS: [string, () => Promise<Job[]>][] = [
  ["Adzuna", adzuna],
  ["Himalayas", himalayas],
  ["Jobicy", jobicy],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Query every provider in parallel, drop out-of-scope roles and merge duplicates.
export async function collectJobs(): Promise<{ jobs: Job[]; sources: SourceResult[] }> {
  const results = await Promise.allSettled(PROVIDERS.map(([, fn]) => fn()));
  const sources: SourceResult[] = [];
  const byKey = new Map<string, Job>();
  results.forEach((r, i) => {
    const source = PROVIDERS[i][0];
    if (r.status === "rejected") {
      sources.push({ source, ok: false, count: 0, error: String((r.reason as Error)?.message || r.reason) });
      return;
    }
    const kept = r.value.filter(keep);
    sources.push({ source, ok: true, count: kept.length });
    for (const job of kept) {
      const key = norm(job.title) + "|" + norm(job.company);
      const prev = byKey.get(key);
      // Prefer the listing with a real (non-estimated) salary, then the newest.
      const better = !prev ||
        (!!job.max && !job.estimated && (!prev.max || prev.estimated)) ||
        (!!job.max === !!prev.max && job.estimated === prev.estimated && job.date > prev.date);
      if (better) byKey.set(key, job);
    }
  });
  return { jobs: [...byKey.values()], sources };
}
