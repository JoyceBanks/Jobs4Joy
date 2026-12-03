import { sql } from "drizzle-orm";
import { authorized, json } from "./_shared/core.mjs";
import { collectJobs } from "../../lib/sources.js";
import { db, jobs as jobsTable, appState } from "../../db/index.js";

export default async (req: Request) => {
  if (!authorized(req)) return json({ error: "Incorrect password, or the server password is shorter than 16 characters." }, 401);
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);
  try {
    const { jobs, sources } = await collectJobs();
    if (!jobs.length && sources.every((s) => !s.ok)) return json({ error: "All job providers failed: " + sources.map((s) => s.source + " (" + s.error + ")").join(", "), sources }, 503);
    const rows = jobs.map((j) => ({
      id: j.id, source: j.source, title: j.title, company: j.company, location: j.location, remote: j.remote,
      salaryMin: j.min, salaryMax: j.max, salaryEstimated: j.estimated,
      postedAt: j.date ? new Date(j.date) : null, url: j.url, description: j.description,
    }));
    try {
      for (let i = 0; i < rows.length; i += 200) {
        await db.insert(jobsTable).values(rows.slice(i, i + 200)).onConflictDoUpdate({
          target: jobsTable.id,
          set: { title: sql`excluded.title`, company: sql`excluded.company`, location: sql`excluded.location`, salaryMin: sql`excluded.salary_min`, salaryMax: sql`excluded.salary_max`, url: sql`excluded.url`, description: sql`excluded.description`, lastSeenAt: sql`now()` },
        });
      }
      const value = { at: Date.now(), sources, count: jobs.length };
      await db.insert(appState).values({ key: "feed", value }).onConflictDoUpdate({ target: appState.key, set: { value, updatedAt: sql`now()` } });
    } catch (e) { console.error("Storing jobs failed", e); }
    return json({ jobs, sources, partial: sources.some((s) => !s.ok), at: Date.now() });
  } catch (e) {
    return json({ error: (e as Error).message }, 503);
  }
};
