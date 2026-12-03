import { pgTable, text, integer, boolean, timestamp, jsonb, index } from "drizzle-orm/pg-core";

// Live vacancies collected from the job providers. Upserted on every refresh.
export const jobs = pgTable(
  "jobs",
  {
    id: text().primaryKey(), // "<source>:<provider id>"
    source: text().notNull(),
    title: text().notNull(),
    company: text().notNull(),
    location: text().notNull(),
    remote: boolean().notNull().default(false),
    salaryMin: integer("salary_min").notNull().default(0),
    salaryMax: integer("salary_max").notNull().default(0),
    salaryEstimated: boolean("salary_estimated").notNull().default(false),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    url: text().notNull(),
    description: text().notNull().default(""),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("jobs_last_seen_idx").on(t.lastSeenAt)],
);

// Jobs the user hearted. Stores a snapshot so a saved job survives after it leaves the feed.
export const savedJobs = pgTable("saved_jobs", {
  jobId: text("job_id").primaryKey(),
  job: jsonb().notNull(),
  savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
});

// Application tracker entries.
export const applications = pgTable("applications", {
  jobId: text("job_id").primaryKey(),
  job: jsonb().notNull(),
  status: text().notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Single-row preferences for this personal app (id is always 1).
export const preferences = pgTable("preferences", {
  id: integer().primaryKey(),
  minimumSalary: integer("minimum_salary").notNull().default(60000),
  filter: text().notNull().default("all"),
  search: text().notNull().default(""),
  lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Web Push subscriptions (one per installed device/browser).
export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text().primaryKey(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Small key/value records: feed refresh metadata, digest history.
export const appState = pgTable("app_state", {
  key: text().primaryKey(),
  value: jsonb().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
