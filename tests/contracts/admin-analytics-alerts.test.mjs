import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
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

const job = load("src/lib/admin-analytics-job.ts", {
  "@/lib/analytics/report": {},
  "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
});

function summary(events, activeCompanies) {
  return { data: { totals: { events, active_companies: activeCompanies } }, error: null };
}

function mockAdmin(summaries) {
  const rpcCalls = [];
  const writes = [];
  return {
    rpcCalls,
    writes,
    rpc: async (_name, params) => {
      rpcCalls.push(params);
      return summaries.shift();
    },
    from(table) {
      const query = { table, filters: [], operation: null, payload: null };
      const chain = {
        select: () => chain,
        eq: (...args) => { query.filters.push(["eq", ...args]); return chain; },
        neq: (...args) => { query.filters.push(["neq", ...args]); return chain; },
        update: (payload) => { query.operation = "update"; query.payload = payload; return chain; },
        insert: (payload) => { query.operation = "insert"; query.payload = payload; return chain; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolvePromise, rejectPromise) => {
          if (query.operation) writes.push({ table: query.table, ...query });
          return Promise.resolve({ error: null }).then(resolvePromise, rejectPromise);
        },
      };
      return chain;
    },
  };
}

const atTaipeiEight = new Date("2026-12-02T00:00:00.000Z");

test("zero-event alert requires the previous seven complete days to total at least ten", async () => {
  const admin = mockAdmin([summary(0, 0), summary(0, 0), summary(9, 4)]);

  await job.checkBusinessAlerts(admin, atTaipeiEight);

  assert.equal(admin.rpcCalls.length, 3);
  assert.deepEqual(admin.rpcCalls[2], {
    p_date_from: "2026-11-24T00:00:00+08:00",
    p_date_to: "2026-12-01T00:00:00+08:00",
    p_grain: "day",
    p_filters: {},
  });
  assert.equal(admin.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), false);
});

test("zero-event alert is created when the previous seven complete days total ten", async () => {
  const admin = mockAdmin([summary(0, 0), summary(0, 0), summary(10, 4)]);

  await job.checkBusinessAlerts(admin, atTaipeiEight);

  assert.equal(admin.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), true);
});

test("zero events alert immediately when the adjacent comparison period has events", async () => {
  const admin = mockAdmin([summary(0, 4), summary(2, 4), summary(9, 4)]);

  await job.checkBusinessAlerts(admin, atTaipeiEight);

  assert.equal(admin.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), true);
});

test("daily decline threshold includes exactly fifty percent only when baseline is at least ten", async () => {
  const atThreshold = mockAdmin([summary(50, 8), summary(100, 8), summary(700, 8)]);
  await job.checkBusinessAlerts(atThreshold, atTaipeiEight);
  assert.equal(atThreshold.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), true);

  const belowThreshold = mockAdmin([summary(51, 8), summary(100, 8), summary(700, 8)]);
  await job.checkBusinessAlerts(belowThreshold, atTaipeiEight);
  assert.equal(belowThreshold.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), false);

  const smallBaseline = mockAdmin([summary(4, 8), summary(8, 8), summary(30, 8)]);
  await job.checkBusinessAlerts(smallBaseline, atTaipeiEight);
  assert.equal(smallBaseline.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_events_drop"), false);
});

test("active-company decline creates its own alert and does not share event recovery", async () => {
  const admin = mockAdmin([summary(100, 4), summary(100, 10), summary(700, 12)]);

  await job.checkBusinessAlerts(admin, atTaipeiEight);

  assert.equal(admin.writes.some((write) => write.operation === "insert" && write.payload.rule_key === "b2b_active_companies_drop"), true);
  assert.equal(admin.writes.some((write) => write.operation === "update" && write.filters.some((filter) => filter[0] === "eq" && filter[1] === "rule_key" && filter[2] === "b2b_events_drop")), true);

  const restored = mockAdmin([summary(100, 10), summary(100, 10), summary(700, 12)]);
  await job.checkBusinessAlerts(restored, atTaipeiEight);
  assert.equal(restored.writes.some((write) => write.operation === "update" && write.filters.some((filter) => filter[0] === "eq" && filter[1] === "rule_key" && filter[2] === "b2b_active_companies_drop")), true);
});

test("missing aggregate metrics fail the check instead of becoming zero alerts", async () => {
  const admin = mockAdmin([{ data: { totals: { events: 0 } }, error: null }, summary(10, 10), summary(70, 10)]);

  await assert.rejects(job.checkBusinessAlerts(admin, atTaipeiEight));
  assert.equal(admin.writes.length, 0);
});
