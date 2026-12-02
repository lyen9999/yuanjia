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

function mockAdmin({ rows, removeResults = [], updateErrors = [] }) {
  const removedPaths = [];
  const updates = [];
  return {
    rows,
    removedPaths,
    updates,
    storage: {
      from: () => ({
        remove: async (paths) => {
          removedPaths.push(...paths);
          const result = removeResults.shift();
          if (result instanceof Error) throw result;
          return result ?? { data: [{ name: paths[0] }], error: null };
        },
      }),
    },
    from(table) {
      const query = { table, filters: [], operation: null, payload: null };
      const chain = {
        select: () => chain,
        lt: (...args) => { query.filters.push(["lt", ...args]); return chain; },
        not: (...args) => { query.filters.push(["not", ...args]); return chain; },
        limit: () => chain,
        eq: (...args) => { query.filters.push(["eq", ...args]); return chain; },
        update: (payload) => { query.operation = "update"; query.payload = payload; return chain; },
        then: (resolvePromise, rejectPromise) => {
          if (!query.operation) {
            return Promise.resolve({ data: rows.filter((row) => row.file_path), error: null }).then(resolvePromise, rejectPromise);
          }
          updates.push(query);
          const error = updateErrors.shift() ?? null;
          if (!error) {
            const id = query.filters.find((filter) => filter[0] === "eq" && filter[1] === "id")?.[2];
            const row = rows.find((candidate) => candidate.id === id);
            if (row) Object.assign(row, query.payload);
          }
          return Promise.resolve({ error }).then(resolvePromise, rejectPromise);
        },
      };
      return chain;
    },
  };
}

function expiredRun(id, filePath) {
  return { id, file_path: filePath, expires_at: "2026-11-01T00:00:00.000Z" };
}

test("Storage deletion failure keeps the database path for the next Cron retry", async () => {
  const admin = mockAdmin({
    rows: [expiredRun("run-1", "scheduled/one.csv")],
    removeResults: [{ data: null, error: { message: "storage unavailable" } }],
  });
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args);
  try {
    assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:00:00.000Z")), 0);
  } finally {
    console.error = originalError;
  }

  assert.equal(admin.rows[0].file_path, "scheduled/one.csv");
  assert.equal(admin.updates.length, 0);
  assert.deepEqual(admin.removedPaths, ["scheduled/one.csv"]);
  assert.equal(errors.length, 1);
  assert.deepEqual(errors[0][1], { run_id: "run-1", stage: "storage_remove", error: "storage unavailable" });

  assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:05:00.000Z")), 1);
  assert.equal(admin.rows[0].file_path, null);
  assert.deepEqual(admin.removedPaths, ["scheduled/one.csv", "scheduled/one.csv"]);
});

test("one Storage failure does not prevent other expired files from being cleaned", async () => {
  const admin = mockAdmin({
    rows: [expiredRun("run-1", "scheduled/one.csv"), expiredRun("run-2", "scheduled/two.csv")],
    removeResults: [
      { data: null, error: { message: "permission denied" } },
      { data: [{ name: "scheduled/two.csv" }], error: null },
    ],
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:00:00.000Z")), 1);
  } finally {
    console.error = originalError;
  }

  assert.equal(admin.rows[0].file_path, "scheduled/one.csv");
  assert.equal(admin.rows[1].file_path, null);
  assert.deepEqual(admin.removedPaths, ["scheduled/one.csv", "scheduled/two.csv"]);
});

test("database update failure keeps the path and leaves it eligible for retry", async () => {
  const admin = mockAdmin({
    rows: [expiredRun("run-1", "scheduled/one.csv")],
    updateErrors: [{ message: "database unavailable" }],
  });
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args);
  try {
    assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:00:00.000Z")), 0);
  } finally {
    console.error = originalError;
  }

  assert.equal(admin.rows[0].file_path, "scheduled/one.csv");
  assert.equal(errors.length, 1);
  assert.deepEqual(errors[0][1], { run_id: "run-1", stage: "database_clear_path", error: "database unavailable" });
  assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:05:00.000Z")), 1);
  assert.equal(admin.rows[0].file_path, null);
});

test("thrown Storage network error is logged and keeps the file eligible for retry", async () => {
  const admin = mockAdmin({
    rows: [expiredRun("run-1", "scheduled/one.csv")],
    removeResults: [new Error("network unavailable")],
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(await job.cleanupExpiredFiles(admin, new Date("2026-12-02T00:00:00.000Z")), 0);
  } finally {
    console.error = originalError;
  }

  assert.equal(admin.rows[0].file_path, "scheduled/one.csv");
  assert.equal(admin.updates.length, 0);
});
