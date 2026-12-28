import { addDays, httpUrl, isDate, zonedEpoch, zonedParts } from "./time.js";
import { t } from "./i18n.js";

export const SCHEDULE_KEY = "campusHubSchedule";
export const CLASS_NOTIFIED_KEY = "campusHubClassNotified";

export function emptyScheduleConfig() {
  return {
    version: 1,
    revision: 0,
    settings: {
      timeZone: "Asia/Hong_Kong",
      classReminderEnabled: false,
      classReminderLeadMinutes: 10
    },
    courses: []
  };
}

function fail(message) {
  throw new Error(message);
}

export function validateScheduleConfig(input, lang = "zh-CN") {
  if (!input || input.version !== 1 || !Array.isArray(input.courses)) {
    fail(t("err.invalidScheduleFile", {}, lang));
  }
  if (input.courses.length > 200) {
    fail(t("err.maxCourses", {}, lang));
  }
  const s = input.settings || {};
  try {
    if (typeof s.timeZone !== "string" || !s.timeZone.trim()) throw new Error();
    zonedParts(Date.now(), s.timeZone.trim());
  } catch {
    fail(t("err.invalidTimeZone", {}, lang));
  }
  const leadMinutes = Number(s.classReminderLeadMinutes ?? 10);
  if (!Number.isInteger(leadMinutes) || leadMinutes < 1 || leadMinutes > 120) {
    fail(t("err.invalidLeadMinutes", {}, lang));
  }

  const ids = new Set();
  const courses = input.courses.map(item => {
    if (!item || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id.trim())) {
      fail(t("err.duplicateCourseId", {}, lang));
    }
    const id = item.id.trim();
    ids.add(id);

    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || name.length > 100) {
      fail(t("err.invalidCourseName", {}, lang));
    }
    const room = typeof item.room === "string" ? item.room.trim() : "";
    if (room.length > 60) {
      fail(t("err.invalidRoom", {}, lang));
    }
    if (!Array.isArray(item.days) || !item.days.length || item.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
      fail(t("err.invalidDays", { name }, lang));
    }
    if (typeof item.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) {
      fail(t("err.invalidStartTime", { name }, lang));
    }
    const endTime = typeof item.endTime === "string" ? item.endTime.trim() : "";
    if (endTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) {
      fail(t("err.invalidEndTime", { name }, lang));
    }
    let url = "";
    if (item.url && String(item.url).trim()) {
      url = httpUrl(String(item.url).trim()) || "";
      if (!url) fail(t("err.invalidCourseUrl", { name }, lang));
    }
    const startDate = item.startDate ? String(item.startDate).trim() : "";
    const endDate = item.endDate ? String(item.endDate).trim() : "";
    if (startDate && !isDate(startDate)) fail(t("err.invalidStartDate", {}, lang));
    if (endDate && !isDate(endDate)) fail(t("err.invalidEndDate", {}, lang));
    if (startDate && endDate && startDate > endDate) fail(t("err.endBeforeStart", {}, lang));

    let dateRanges = [];
    if (item.dateRanges !== undefined && item.dateRanges !== null) {
      if (!Array.isArray(item.dateRanges) || item.dateRanges.length > 20) {
        fail(t("err.invalidDateRanges", {}, lang));
      }
      const seenRanges = new Set();
      for (const range of item.dateRanges) {
        const rs = String(range?.start || "").trim();
        const re = String(range?.end || "").trim();
        if (!isDate(rs) || !isDate(re) || rs > re) {
          fail(t("err.invalidDateRangeItem", {}, lang));
        }
        const rk = `${rs}|${re}`;
        if (!seenRanges.has(rk)) {
          seenRanges.add(rk);
          dateRanges.push({ start: rs, end: re });
        }
      }
      dateRanges.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    }

    return {
      id,
      name,
      room,
      days: [...new Set(item.days)].sort((a, b) => a - b),
      time: item.time,
      endTime,
      url,
      startDate,
      endDate,
      dateRanges,
      enabled: item.enabled !== false
    };
  });

  return {
    version: 1,
    revision: Number(input.revision) || 0,
    settings: {
      timeZone: s.timeZone.trim(),
      classReminderEnabled: Boolean(s.classReminderEnabled),
      classReminderLeadMinutes: leadMinutes
    },
    courses
  };
}

function classOccurrence(course, date, timeZone) {
  if (!course.enabled) return null;
  if ((course.startDate && date < course.startDate) || (course.endDate && date > course.endDate)) return null;
  if (!course.days.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) return null;
  const at = zonedEpoch(date, course.time, timeZone);
  if (at === null) return null;
  return {
    course,
    at,
    key: `${course.id}|${date}|${course.time}|${timeZone}`
  };
}

export function nextClassOccurrence(config, now = Date.now()) {
  const zone = config?.settings?.timeZone || "Asia/Hong_Kong";
  const today = zonedParts(now, zone).date;
  let next = null;
  for (const course of config?.courses || []) {
    if (!course.enabled) continue;
    const start = course.startDate && course.startDate > today ? course.startDate : today;
    for (let i = 0; i < 8; i++) {
      const occ = classOccurrence(course, addDays(start, i), zone);
      if (occ && occ.at > now && (!next || occ.at < next.at)) {
        next = occ;
      }
    }
  }
  return next;
}

export function findDueClassReminders(config, notifiedMap = {}, now = Date.now()) {
  if (!config?.settings?.classReminderEnabled) return [];
  const zone = config.settings.timeZone || "Asia/Hong_Kong";
  const leadMs = (Number(config.settings.classReminderLeadMinutes) || 10) * 60_000;
  const today = zonedParts(now, zone).date;
  const notified = notifiedMap && typeof notifiedMap === "object" ? notifiedMap : {};
  const due = [];

  for (const date of [today, addDays(today, 1)]) {
    for (const course of config.courses || []) {
      const occ = classOccurrence(course, date, zone);
      if (!occ) continue;
      if (occ.at > now && occ.at - now <= leadMs && !notified[occ.key]) {
        due.push({
          ...occ,
          minutesLeft: Math.max(1, Math.ceil((occ.at - now) / 60_000))
        });
      }
    }
  }
  return due.sort((a, b) => a.at - b.at || a.course.name.localeCompare(b.course.name));
}

export function pruneClassNotified(notifiedMap, now = Date.now()) {
  if (!notifiedMap || typeof notifiedMap !== "object") return {};
  const kept = {};
  for (const [key, at] of Object.entries(notifiedMap)) {
    if (Number.isFinite(at) && now - at < 7 * 86400_000) kept[key] = at;
  }
  return kept;
}
