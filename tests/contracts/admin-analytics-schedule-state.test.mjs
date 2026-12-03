import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

const root = resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);

function load(relative, mocks = {}, cache = new Map()) {
  const path = resolve(root, relative);
  if (cache.has(path)) return cache.get(path).exports;
  const moduleRecord = { exports: {} };
  cache.set(path, moduleRecord);
  const source = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const localRequire = (id) => {
    if (id in mocks) return mocks[id];
    const base = id.startsWith("@/")
      ? resolve(root, "src", id.slice(2))
      : id.startsWith(".")
        ? resolve(dirname(path), id)
        : null;
    if (!base) return require(id);
    const candidate = existsSync(base + ".ts") ? base + ".ts" : base;
    return load(candidate, mocks, cache);
  };
  new Function("exports", "require", "module", source)(moduleRecord.exports, localRequire, moduleRecord);
  return moduleRecord.exports;
}

function mockAdmin(schedule) {
  const state = { schedule: { ...schedule }, insertedRuns: [] };
  async function execute(query) {
    if (query.operation === "insert" && query.table === "admin_analytics_export_runs") {
      state.insertedRuns.push({ ...query.payload });
      return { error: null };
    }
    if (query.operation === "update" && query.table === "admin_analytics_schedules") {
      if (query.filters.some(([column, value]) => state.schedule[column] !== value)) return { error: null };
      Object.assign(state.schedule, query.payload);
      return { error: null };
    }
    if (query.table === "admin_analytics_schedules" && query.operation === "select") {
      return { data: state.schedule.is_active ? [{ ...state.schedule }] : [], error: null };
    }
    return { data: [], error: null };
  }

  return {
    state,
    from(table) {
      const query = { table, operation: null, payload: null, filters: [] };
      const chain = {
        select: () => { query.operation = "select"; return chain; },
        eq: (column, value) => { query.filters.push([column, value]); return chain; },
        insert: (payload) => { query.operation = "insert"; query.payload = payload; return chain; },
        update: (payload) => { query.operation = "update"; query.payload = payload; return chain; },
        then: (resolvePromise, rejectPromise) => Promise.resolve(execute(query)).then(resolvePromise, rejectPromise),
      };
      return chain;
    },
  };
}

const extensions = load("src/lib/admin-analytics-extensions.ts");
const job = load("src/lib/admin-analytics-job.ts", {
  "@/lib/admin-analytics-extensions": extensions,
  "@/lib/analytics/report": {},
  "@/lib/supabase/admin": {},
});

test("enqueueing a due schedule advances next_run_at to its next occurrence", async () => {
  const admin = mockAdmin({
    id: "schedule-daily",
    is_active: true,
    name: "daily report",
    frequency: "daily",
    time_local: "09:03:00",
    weekday: null,
    month_day: null,
    query_scope: { date_from: "2026-12-02", date_to: "2026-12-03", filters: {} },
    created_by: "admin-1",
    next_run_at: "2026-12-03T01:03:00.000Z",
  });

  const queued = await job.enqueueDueSchedules(admin, new Date("2026-12-03T01:05:00.000Z"));

  assert.equal(queued, 1);
  assert.equal(admin.state.insertedRuns[0].scheduled_for, "2026-12-03T01:03:00.000Z");
  assert.equal(admin.state.schedule.next_run_at, "2026-12-04T01:03:00.000Z");
});

test("a missed schedule window refreshes a stale next_run_at without enqueueing a run", async () => {
  const admin = mockAdmin({
    id: "schedule-missed",
    is_active: true,
    name: "daily report",
    frequency: "daily",
    time_local: "09:03:00",
    weekday: null,
    month_day: null,
    query_scope: { date_from: "2026-12-02", date_to: "2026-12-03", filters: {} },
    created_by: "admin-1",
    next_run_at: "2026-12-03T01:03:00.000Z",
  });

  const queued = await job.enqueueDueSchedules(admin, new Date("2026-12-03T01:10:00.000Z"));

  assert.equal(queued, 0);
  assert.equal(admin.state.insertedRuns.length, 0);
  assert.equal(admin.state.schedule.next_run_at, "2026-12-04T01:03:00.000Z");
});
