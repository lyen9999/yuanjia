import assert from "node:assert/strict";
import test from "node:test";
import { getDueScheduleAt, getNextScheduleAt, isScheduleDue } from "../../src/lib/admin-analytics-extensions.ts";

test("daily schedule due between five-minute cron ticks runs on the next tick", () => {
  const schedule = { frequency: "daily", time_local: "09:03:00" };

  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:05:00Z"), "2026-09-11T01:03:00.000Z");
  assert.equal(isScheduleDue(schedule, "2026-09-11T01:05:00Z"), true);
  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:07:00Z"), "2026-09-11T01:03:00.000Z");
});

test("daily schedule runs on an exact Taipei-time cron match", () => {
  const schedule = { frequency: "daily", time_local: "09:05:00" };

  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:05:00Z"), "2026-09-11T01:05:00.000Z");
});

test("schedule is not due before its local time or after the missed cron window", () => {
  const schedule = { frequency: "daily", time_local: "09:03:00" };

  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:00:00Z"), null);
  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:08:00Z"), null);
  assert.equal(getDueScheduleAt(schedule, "2026-09-11T01:10:00Z"), null);
});

test("weekly schedule due before midnight runs on the next local-date tick", () => {
  const schedule = { frequency: "weekly", time_local: "23:58:00", weekday: 0 };

  assert.equal(getDueScheduleAt(schedule, "2026-09-13T16:00:00Z"), "2026-09-13T15:58:00.000Z");
});

test("monthly last-day schedule due before midnight runs on the next local-date tick", () => {
  const schedule = { frequency: "monthly", time_local: "23:58:00", month_day: 31 };

  assert.equal(getDueScheduleAt(schedule, "2026-09-30T16:00:00Z"), "2026-09-30T15:58:00.000Z");
});

test("next daily, weekly and monthly schedule times use Taipei calendar rules", () => {
  assert.equal(
    getNextScheduleAt({ frequency: "daily", time_local: "09:03:00" }, "2026-12-03T01:02:00Z"),
    "2026-12-03T01:03:00.000Z",
  );
  assert.equal(
    getNextScheduleAt({ frequency: "weekly", time_local: "09:03:00", weekday: 1 }, "2026-12-03T01:02:00Z"),
    "2026-12-07T01:03:00.000Z",
  );
  assert.equal(
    getNextScheduleAt({ frequency: "monthly", time_local: "09:00:00", month_day: 31 }, "2026-02-27T00:00:00Z"),
    "2026-02-28T01:00:00.000Z",
  );
});

test("next schedule time is strictly after the supplied instant and rejects invalid rules", () => {
  assert.equal(
    getNextScheduleAt({ frequency: "daily", time_local: "09:03:00" }, "2026-12-03T01:03:00Z"),
    "2026-12-04T01:03:00.000Z",
  );
  assert.equal(getNextScheduleAt({ frequency: "weekly", time_local: "09:00:00", weekday: 8 }, "2026-12-03T00:00:00Z"), null);
  assert.equal(getNextScheduleAt({ frequency: "daily", time_local: "25:00:00" }, "2026-12-03T00:00:00Z"), null);
});
