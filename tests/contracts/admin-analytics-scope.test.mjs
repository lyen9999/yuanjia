import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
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

const analytics = load("src/lib/analytics/report.ts");
const { queryFromScope } = load("src/lib/admin-analytics-job.ts", {
  "@/lib/analytics/report": analytics,
  "@/lib/supabase/admin": { createAdminClient: () => { throw new Error("not used in this test"); } },
});

const dates = { date_from: "2026-09-01", date_to: "2026-09-07" };

test("empty scope arrays mean no filter and produce a valid analytics query", () => {
  const query = queryFromScope({
    ...dates,
    filters: { customer_tier_snapshot: [], channel_snapshot: [], event_name: [] },
  });

  assert.ok(query);
  assert.deepEqual(query.filters.customer_tier_snapshot, []);
  assert.deepEqual(query.filters.channel_snapshot, []);
  assert.deepEqual(query.filters.event_name, []);
});

test("non-empty scope filters are preserved", () => {
  const query = queryFromScope({
    ...dates,
    filters: { customer_tier_snapshot: ["gold"], channel_snapshot: ["wholesale"] },
  });

  assert.ok(query);
  assert.deepEqual(query.filters.customer_tier_snapshot, ["gold"]);
  assert.deepEqual(query.filters.channel_snapshot, ["wholesale"]);
});

test("invalid blank values remain rejected", () => {
  assert.equal(queryFromScope({
    ...dates,
    filters: { customer_tier_snapshot: [""] },
  }), null);
});
