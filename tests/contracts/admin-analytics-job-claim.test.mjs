import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import ts from "typescript";

const root = resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);
const now = new Date("2026-12-03T03:00:00.000Z");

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

function mockAdmin(initialRun) {
  const run = { ...initialRun };
  const schedule = { id: initialRun.schedule_id, last_run_at: null, next_run_at: null };
  const effects = { reports: 0, reportQueries: [], uploads: 0, audits: 0, runUpdates: [] };
  let candidateReads = 0;
  let releaseCandidateReads;
  const candidatesReady = new Promise((resolvePromise) => { releaseCandidateReads = resolvePromise; });

  async function execute(query) {
    if (query.operation === "insert") {
      if (query.table === "analytics_export_audits") effects.audits += 1;
      return { error: null };
    }
    if (query.operation === "update") {
      if (query.table === "admin_analytics_schedules") {
        const matches = query.filters.every(([operator, column, value]) => operator === "eq" && schedule[column] === value);
        if (!matches) return { error: null };
        Object.assign(schedule, query.payload);
        return { error: null };
      }
      const matches = query.table === "admin_analytics_export_runs"
        && query.filters.every(([operator, column, value]) => {
          if (operator === "eq") return run[column] === value;
          if (operator === "neq") return run[column] !== value;
          if (operator === "lte") return run[column] !== null && run[column] <= value;
          return false;
        });
      if (!matches) return query.selection ? { data: null, error: null } : { error: null };
      effects.runUpdates.push({ filters: query.filters, payload: query.payload });
      Object.assign(run, query.payload);
      return query.selection ? { data: { ...run }, error: null } : { error: null };
    }
    if (query.table === "admin_analytics_export_runs" && query.or) {
      const snapshot = { ...run };
      candidateReads += 1;
      if (candidateReads === 2) releaseCandidateReads();
      await candidatesReady;
      const eligible = snapshot.status === "queued"
        || (snapshot.status === "failed" && snapshot.next_retry_at && snapshot.next_retry_at <= now.toISOString());
      return { data: eligible ? [snapshot] : [], error: null };
    }
    return { data: [], error: null };
  }

  return {
    run,
    schedule,
    effects,
    storage: { from: () => ({ upload: async () => { effects.uploads += 1; return { error: null }; } }) },
    from(table) {
      const query = { table, filters: [], operation: null, payload: null, selection: null, or: null };
      const chain = {
        select: (columns) => { query.selection = columns ?? "*"; return chain; },
        or: (expression) => { query.or = expression; return chain; },
        order: () => chain,
        limit: () => chain,
        eq: (column, value) => { query.filters.push(["eq", column, value]); return chain; },
        neq: (column, value) => { query.filters.push(["neq", column, value]); return chain; },
        lte: (column, value) => { query.filters.push(["lte", column, value]); return chain; },
        update: (payload) => { query.operation = "update"; query.payload = payload; return chain; },
        insert: (payload) => { query.operation = "insert"; query.payload = payload; return chain; },
        maybeSingle: () => execute(query),
        then: (resolvePromise, rejectPromise) => Promise.resolve(execute(query)).then(resolvePromise, rejectPromise),
      };
      return chain;
    },
  };
}

async function assertOnlyOneWorkerExecutes(status, attempt, nextRetryAt = null) {
  const admin = mockAdmin({
    id: "run-1",
    status,
    attempt,
    max_attempts: 3,
    next_retry_at: nextRetryAt,
    query_scope: { date_from: "2026-12-02", date_to: "2026-12-03", filters: {} },
    schedule_id: "schedule-1",
    triggered_by: "admin-1",
    created_at: "2026-12-03T02:00:00.000Z",
  });
  const mocks = {
    "@/lib/admin-analytics-extensions": { nextRetryAt: () => null },
    "@/lib/analytics/report": {
      getB2bAnalyticsReport: async (_admin, query) => {
        admin.effects.reports += 1;
        admin.effects.reportQueries.push(query);
        return {};
      },
      parseAnalyticsFilters: () => ({ query: { dateToValue: "2026-12-03" } }),
      reportToCsv: () => "metric\r\n1",
    },
    "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
  };
  const job = load("src/lib/admin-analytics-job.ts", mocks);

  const [first, second] = await Promise.all([
    job.executeQueuedRuns(admin, now),
    job.executeQueuedRuns(admin, now),
  ]);

  assert.equal(first + second, 1);
  assert.equal(admin.effects.reports, 1);
  assert.equal(admin.effects.uploads, 1);
  assert.equal(admin.effects.audits, 1);
  assert.equal(admin.run.attempt, attempt + 1);
  assert.equal(admin.run.status, "succeeded");
  assert.equal(admin.schedule.last_run_at, admin.run.completed_at);
  const claim = admin.effects.runUpdates.find((write) => write.payload.status === "running");
  assert.ok(claim, "the winning worker atomically marks the run as running");
  assert.ok(claim.filters.some(([operator, column, value]) => operator === "eq" && column === "status" && value === status));
  if (status === "failed") {
    assert.ok(claim.filters.some(([operator, column]) => operator === "lte" && column === "next_retry_at"));
  }
}

test("two Cron workers can only claim and execute one queued run", async () => {
  await assertOnlyOneWorkerExecutes("queued", 0);
});

test("two Cron workers can only claim an eligible failed run once", async () => {
  await assertOnlyOneWorkerExecutes("failed", 1, "2026-12-03T02:59:00.000Z");
});

test("empty saved-filter arrays do not invalidate a scheduled export scope", async () => {
  const admin = mockAdmin({
    id: "run-empty-scope",
    status: "queued",
    attempt: 0,
    max_attempts: 3,
    next_retry_at: null,
    query_scope: {
      date_from: "2026-12-02",
      date_to: "2026-12-03",
      filters: {
        customer_tier_snapshot: [],
        channel_snapshot: [],
        product_reference: [],
        product_category: [],
        product_brand: [],
        event_name: [],
        filter_type: [],
        finder_question: [],
      },
    },
    schedule_id: "schedule-1",
    triggered_by: "admin-1",
    created_at: "2026-12-03T02:00:00.000Z",
  });
  const analytics = load("src/lib/analytics/report.ts");
  const mocks = {
    "@/lib/admin-analytics-extensions": { nextRetryAt: () => null },
    "@/lib/analytics/report": {
      getB2bAnalyticsReport: async (_admin, query) => {
        admin.effects.reports += 1;
        admin.effects.reportQueries.push(query);
        return {};
      },
      parseAnalyticsFilters: analytics.parseAnalyticsFilters,
      reportToCsv: () => "metric\r\n1",
    },
    "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
  };
  const job = load("src/lib/admin-analytics-job.ts", mocks);

  const [first, second] = await Promise.all([
    job.executeQueuedRuns(admin, now),
    job.executeQueuedRuns(admin, now),
  ]);

  assert.equal(first + second, 1);
  assert.equal(admin.effects.reports, 1);
  assert.equal(admin.run.status, "succeeded");
  assert.deepEqual(admin.effects.reportQueries[0].filters, {
    customer_tier_snapshot: [],
    channel_snapshot: [],
    product_reference: [],
    product_category: [],
    product_brand: [],
    event_name: [],
    filter_type: [],
    finder_question: [],
  });
});

test("schedule last-run time advances only after a terminal failed attempt", async () => {
  const admin = mockAdmin({
    id: "run-retry-state",
    status: "queued",
    attempt: 0,
    max_attempts: 3,
    next_retry_at: null,
    query_scope: {},
    schedule_id: "schedule-retry",
    triggered_by: "admin-1",
    created_at: "2026-12-03T02:00:00.000Z",
  });
  const mocks = {
    "@/lib/admin-analytics-extensions": { nextRetryAt: () => "2026-12-03T03:05:00.000Z" },
    "@/lib/analytics/report": { getB2bAnalyticsReport: async () => ({}), parseAnalyticsFilters: () => ({ error: "invalid" }), reportToCsv: () => "" },
    "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
  };
  const job = load("src/lib/admin-analytics-job.ts", mocks);

  const [first, second] = await Promise.all([
    job.executeQueuedRuns(admin, now),
    job.executeQueuedRuns(admin, now),
  ]);

  assert.equal(first + second, 0);
  assert.equal(admin.run.status, "failed");
  assert.equal(admin.run.completed_at, null);
  assert.equal(admin.schedule.last_run_at, null);
});

test("exhausted scheduled export updates the last terminal run time", async () => {
  const admin = mockAdmin({
    id: "run-final-failure",
    status: "queued",
    attempt: 2,
    max_attempts: 3,
    next_retry_at: null,
    query_scope: {},
    schedule_id: "schedule-final",
    triggered_by: "admin-1",
    created_at: "2026-12-03T02:00:00.000Z",
  });
  const mocks = {
    "@/lib/admin-analytics-extensions": { nextRetryAt: () => "2026-12-03T03:05:00.000Z" },
    "@/lib/analytics/report": { getB2bAnalyticsReport: async () => ({}), parseAnalyticsFilters: () => ({ error: "invalid" }), reportToCsv: () => "" },
    "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
  };
  const job = load("src/lib/admin-analytics-job.ts", mocks);

  const [first, second] = await Promise.all([
    job.executeQueuedRuns(admin, now),
    job.executeQueuedRuns(admin, now),
  ]);

  assert.equal(first + second, 0);
  assert.equal(admin.run.status, "failed");
  assert.ok(admin.run.completed_at);
  assert.equal(admin.schedule.last_run_at, admin.run.completed_at);
});
