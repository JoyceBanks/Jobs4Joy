import { eq, sql } from "drizzle-orm";
import { authorized, json } from "./_shared/core.mjs";
import { db, savedJobs, applications, preferences } from "../../db/index.js";

const STATUSES = ["Interested", "Applied", "Interview", "Offer", "Rejected", "Withdrawn"];
const FILTERS = ["all", "remote", "local"];
const cleanJob = (j: any) => ({
  id: String(j.id).slice(0, 300), source: String(j.source || ""), title: String(j.title || "").slice(0, 300), company: String(j.company || "").slice(0, 200),
  location: String(j.location || "").slice(0, 200), remote: !!j.remote, min: Number(j.min) || 0, max: Number(j.max) || 0, estimated: !!j.estimated,
  date: String(j.date || ""), url: String(j.url || "").slice(0, 2000), description: String(j.description || "").slice(0, 2000),
});

export default async (req: Request) => {
  if (!authorized(req)) return json({ error: "Incorrect access password." }, 401);
  try {
    if (req.method === "GET") {
      const [saved, apps, prefs] = await Promise.all([db.select().from(savedJobs), db.select().from(applications), db.select().from(preferences).where(eq(preferences.id, 1))]);
      return json({
        saved: Object.fromEntries(saved.map((s) => [s.jobId, s.job])),
        tracking: Object.fromEntries(apps.map((a) => [a.jobId, { job: a.job, status: a.status, updatedAt: a.updatedAt }])),
        prefs: prefs[0] ? { minimum: prefs[0].minimumSalary, filter: prefs[0].filter } : null,
      });
    }
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const body = await req.json();
    if (body.type === "save") {
      const job = cleanJob(body.job);
      if (body.saved) await db.insert(savedJobs).values({ jobId: job.id, job }).onConflictDoNothing();
      else await db.delete(savedJobs).where(eq(savedJobs.jobId, job.id));
    } else if (body.type === "track") {
      const job = cleanJob(body.job);
      if (!STATUSES.includes(body.status)) await db.delete(applications).where(eq(applications.jobId, job.id));
      else await db.insert(applications).values({ jobId: job.id, job, status: body.status, appliedAt: body.status === "Applied" ? new Date() : null })
        .onConflictDoUpdate({ target: applications.jobId, set: { status: body.status, updatedAt: sql`now()` } });
    } else if (body.type === "prefs") {
      const minimum = Math.max(0, Math.min(1000000, Math.round(Number(body.minimum) || 0)));
      const filter = FILTERS.includes(body.filter) ? body.filter : "all";
      await db.insert(preferences).values({ id: 1, minimumSalary: minimum, filter }).onConflictDoUpdate({ target: preferences.id, set: { minimumSalary: minimum, filter, updatedAt: sql`now()` } });
    } else return json({ error: "Unknown update" }, 400);
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: "Could not reach the database." }, 503);
  }
};
