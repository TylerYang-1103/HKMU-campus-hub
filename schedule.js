import { addDays, httpUrl, isDate, zonedEpoch, zonedParts } from "./time.js";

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

export function validateScheduleConfig(input) {
  if (!input || input.version !== 1 || !Array.isArray(input.courses)) {
    fail("这不是有效的 Campus Hub 课表配置文件。");
  }
  if (input.courses.length > 200) {
    fail("最多保存 200 条课程。");
  }
  const s = input.settings || {};
  try {
    if (typeof s.timeZone !== "string" || !s.timeZone.trim()) throw new Error();
    zonedParts(Date.now(), s.timeZone.trim());
  } catch {
    fail("请输入有效的 IANA 时区，例如 Asia/Hong_Kong。");
  }
  const leadMinutes = Number(s.classReminderLeadMinutes ?? 10);
  if (!Number.isInteger(leadMinutes) || leadMinutes < 1 || leadMinutes > 120) {
    fail("课前提醒时间须为 1–120 分钟之间的整数。");
  }

  const ids = new Set();
  const courses = input.courses.map(item => {
    if (!item || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id.trim())) {
      fail("课程 ID 缺失或重复。");
    }
    const id = item.id.trim();
    ids.add(id);

    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || name.length > 100) {
      fail("课程名称须为 1–100 个字符。");
    }
    const room = typeof item.room === "string" ? item.room.trim() : "";
    if (room.length > 60) {
      fail("教室或备注不能超过 60 个字符。");
    }
    if (!Array.isArray(item.days) || !item.days.length || item.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
      fail(`“${name}”的上课星期无效。`);
    }
    if (typeof item.time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.time)) {
      fail(`“${name}”的上课时间无效。`);
    }
    const endTime = typeof item.endTime === "string" ? item.endTime.trim() : "";
    if (endTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(endTime)) {
      fail(`“${name}”的下课时间无效。`);
    }
    let url = "";
    if (item.url && String(item.url).trim()) {
      url = httpUrl(String(item.url).trim()) || "";
      if (!url) fail(`“${name}”的课程链接须为有效的 http/https 地址。`);
    }
    const startDate = item.startDate ? String(item.startDate).trim() : "";
    const endDate = item.endDate ? String(item.endDate).trim() : "";
    if (startDate && !isDate(startDate)) fail("开始日期格式无效。");
    if (endDate && !isDate(endDate)) fail("结束日期格式无效。");
    if (startDate && endDate && startDate > endDate) fail("结束日期不能早于开始日期。");

    let dateRanges = [];
    if (item.dateRanges !== undefined && item.dateRanges !== null) {
      if (!Array.isArray(item.dateRanges) || item.dateRanges.length > 20) {
        fail("课程日期分段列表无效。");
      }
      const seenRanges = new Set();
      for (const range of item.dateRanges) {
        const rs = String(range?.start || "").trim();
        const re = String(range?.end || "").trim();
        if (!isDate(rs) || !isDate(re) || rs > re) {
          fail("课程日期分段格式无效。");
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
