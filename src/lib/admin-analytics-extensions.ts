export const ANALYTICS_TIME_ZONE = "Asia/Taipei";
export const ANALYTICS_PAGE_SIZE = 50;
export const ANALYTICS_EXPORT_MAX_ATTEMPTS = 3;
export const ANALYTICS_RETRY_MINUTES = 5;

export type ScheduleFrequency = "daily" | "weekly" | "monthly";

export type ScheduleDefinition = {
  frequency: ScheduleFrequency;
  time_local: string;
  weekday?: number | null;
  month_day?: number | null;
};

export function validateSavedFilterName(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return "請輸入常用篩選名稱。";
  if (value.trim().length > 80) return "常用篩選名稱不可超過 80 字。";
  return null;
}

export function resolveMonthlyRunDate(year: number, month: number, requestedDay: number) {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(Math.max(requestedDay, 1), lastDay);
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

export function taipeiParts(value: Date | string = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANALYTICS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    weekday,
    day: Number(get("day")),
  };
}

export function getDueScheduleAt(schedule: ScheduleDefinition, now: Date | string = new Date()) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const currentMs = nowDate.getTime();
  if (!Number.isFinite(currentMs)) return null;

  const currentDate = taipeiParts(nowDate).date;
  if (!currentDate) return null;
  const [year, month, day] = currentDate.split("-").map(Number);
  const previousDate = new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
  const localTime = schedule.time_local.slice(0, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)) return null;
  const intervalMs = 5 * 60 * 1000;

  for (const occurrenceDate of [currentDate, previousDate]) {
    const [occurrenceYear, occurrenceMonth, occurrenceDay] = occurrenceDate.split("-").map(Number);
    const occurrenceWeekday = new Date(Date.UTC(occurrenceYear, occurrenceMonth - 1, occurrenceDay)).getUTCDay();
    const lastDay = new Date(Date.UTC(occurrenceYear, occurrenceMonth, 0)).getUTCDate();
    if (schedule.frequency === "weekly" && occurrenceWeekday !== schedule.weekday) continue;
    if (schedule.frequency === "monthly" && occurrenceDay !== Math.min(schedule.month_day ?? 1, lastDay)) continue;

    const scheduledAtMs = new Date(occurrenceDate + "T" + localTime + ":00+08:00").getTime();
    const elapsedMs = currentMs - scheduledAtMs;
    if (elapsedMs >= 0 && elapsedMs < intervalMs) return new Date(scheduledAtMs).toISOString();
  }
  return null;
}

export function getNextScheduleAt(schedule: ScheduleDefinition, after: Date | string = new Date()) {
  const afterDate = after instanceof Date ? after : new Date(after);
  const afterMs = afterDate.getTime();
  if (!Number.isFinite(afterMs)) return null;
  const localTime = schedule.time_local?.slice(0, 5);
  if (!localTime || !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)) return null;
  if (schedule.frequency === "weekly" && (!Number.isInteger(schedule.weekday) || schedule.weekday! < 0 || schedule.weekday! > 6)) return null;
  if (schedule.frequency === "monthly" && (!Number.isInteger(schedule.month_day) || schedule.month_day! < 1 || schedule.month_day! > 31)) return null;
  if (!["daily", "weekly", "monthly"].includes(schedule.frequency)) return null;

  const [year, month, day] = taipeiParts(afterDate).date.split("-").map(Number);
  for (let offset = 0; offset <= 370; offset += 1) {
    const candidate = new Date(Date.UTC(year, month - 1, day + offset));
    const candidateDate = candidate.toISOString().slice(0, 10);
    const [candidateYear, candidateMonth, candidateDay] = candidateDate.split("-").map(Number);
    const weekday = candidate.getUTCDay();
    const lastDay = new Date(Date.UTC(candidateYear, candidateMonth, 0)).getUTCDate();
    if (schedule.frequency === "weekly" && weekday !== schedule.weekday) continue;
    if (schedule.frequency === "monthly" && candidateDay !== Math.min(schedule.month_day!, lastDay)) continue;

    const scheduledAt = Date.parse(`${candidateDate}T${localTime}:00+08:00`);
    if (scheduledAt > afterMs) return new Date(scheduledAt).toISOString();
  }
  return null;
}

export function isScheduleDue(schedule: ScheduleDefinition, now: Date | string = new Date()) {
  return getDueScheduleAt(schedule, now) !== null;
}
export function isBusinessAnomaly(current: number, previous: number) {
  if (current === 0 && previous > 0) return true;
  return previous >= 10 && current <= previous * 0.5;
}

export function hasNoEventsWithBaseline(current: number, previousSevenDays: number) {
  return current === 0 && previousSevenDays >= 10;
}

export function shouldCreateAlert(existingStatus: string | null | undefined) {
  return existingStatus === null || existingStatus === undefined || existingStatus === "recovered";
}

export function nextRetryAt(from: Date | string = new Date()) {
  const date = from instanceof Date ? new Date(from) : new Date(from);
  date.setUTCMinutes(date.getUTCMinutes() + ANALYTICS_RETRY_MINUTES);
  return date.toISOString();
}
