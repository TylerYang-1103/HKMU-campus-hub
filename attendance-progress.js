import { addDays, httpUrl, isDate, zonedEpoch, zonedParts } from "./time.js";
import { normalizeCourseColorKey } from "./assignments.js";
import { extractCourseCodeKey } from "./ps-schedule.js";
import { t } from "./i18n.js";

export const CHECK_NORMAL_COURSES = new Set([
  "busb200f",
  "bus2000bef",
  "busb220f",
  "bus2020bef"
]);

const MAX_RANGE_DAYS = 366;
const MAX_ARCHIVE_FOLDERS = 50;
const MAX_ATTENDANCE_TARGETS = 200;

export function emptyAttendanceArchive() {
  return { folders: [], courseFolders: {}, deletedKeys: {}, snapshots: {} };
}

export function normalizeAttendanceTargets(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const result = {};
  let count = 0;
  for (const [key, value] of Object.entries(input)) {
    if (count >= MAX_ATTENDANCE_TARGETS) break;
    const cleanKey = String(key || "").trim();
    if (!cleanKey || !value || typeof value !== "object") continue;
    const targetPercent = Number(value.targetPercent);
    if (!Number.isInteger(targetPercent) || targetPercent < 1 || targetPercent > 100) continue;
    let totalOverride = null;
    if (value.totalOverride !== null && value.totalOverride !== undefined && String(value.totalOverride).trim() !== "") {
      const parsedTotal = Number(value.totalOverride);
      if (Number.isInteger(parsedTotal) && parsedTotal >= 1 && parsedTotal <= 200) {
        totalOverride = parsedTotal;
      }
    }
    result[cleanKey] = { targetPercent, totalOverride };
    count++;
  }
  return result;
}

export function validateAttendanceTargetInput(input, lang = "zh-CN") {
  if (!input || typeof input !== "object") {
    throw new Error(t("err.invalidTargetInput", {}, lang));
  }
  const targetPercent = Number(input.targetPercent);
  if (!Number.isInteger(targetPercent) || targetPercent < 1 || targetPercent > 100) {
    throw new Error(t("err.invalidTargetPct", {}, lang));
  }
  let totalOverride = null;
  if (input.totalOverride !== null && input.totalOverride !== undefined && String(input.totalOverride).trim() !== "") {
    const parsedTotal = Number(input.totalOverride);
    if (!Number.isInteger(parsedTotal) || parsedTotal < 1 || parsedTotal > 200) {
      throw new Error(t("err.invalidTotalOverride", {}, lang));
    }
    totalOverride = parsedTotal;
  }
  return { targetPercent, totalOverride };
}

export function computeAttendancePlan({
  targetPercent,
  totalOverride = null,
  totalPlanned = null,
  hasScheduleDates = false,
  elapsed = 0,
  attendedCount = 0,
  rate = null
} = {}) {
  const pct = Number(targetPercent);
  if (!Number.isInteger(pct) || pct < 1 || pct > 100) return null;

  const manualTotal = Number.isInteger(totalOverride) && totalOverride >= 1 ? totalOverride : null;
  const schedTotal = Number.isInteger(totalPlanned) && totalPlanned >= 1 ? totalPlanned : null;
  const totalSessions = manualTotal ?? schedTotal ?? null;
  const totalSource = manualTotal ? "manual" : (schedTotal ? "schedule" : "none");
  const attended = Math.max(0, Number(attendedCount) || 0);
  const knownElapsed = Boolean(hasScheduleDates);
  const elapsedCount = knownElapsed ? Math.max(0, Number(elapsed) || 0) : 0;

  if (totalSessions === null) {
    const planState = rate === null ? "needs_total" : (rate >= pct ? "safe" : "warn");
    return {
      targetPercent: pct,
      totalSessions: null,
      totalSource: "none",
      knownElapsed,
      requiredSessions: null,
      maxAllowedMisses: null,
      missedSoFar: knownElapsed ? Math.max(0, elapsedCount - attended) : null,
      remainingMissAllowance: null,
      remainingSessions: null,
      neededMoreSessions: null,
      maxPossibleAttended: null,
      maxPossibleRate: null,
      achieved: false,
      impossible: false,
      planState
    };
  }

  const N = totalSessions;
  const requiredSessions = Math.min(N, Math.max(1, Math.ceil((N * pct) / 100)));
  const maxAllowedMisses = Math.max(0, N - requiredSessions);
  const neededMoreSessions = Math.max(0, requiredSessions - attended);
  const achieved = attended >= requiredSessions;

  if (knownElapsed) {
    const missedSoFar = Math.max(0, elapsedCount - attended);
    const remainingSessions = Math.max(0, N - Math.min(N, elapsedCount));
    const remainingMissAllowance = maxAllowedMisses - missedSoFar;
    const maxPossibleAttended = attended + remainingSessions;
    const maxPossibleRate = Math.min(100, Math.round((maxPossibleAttended / N) * 100));
    const impossible = !achieved && (remainingMissAllowance < 0 || maxPossibleAttended < requiredSessions);
    const planState = achieved
      ? "achieved"
      : impossible
        ? "impossible"
        : remainingMissAllowance === 0
          ? "tight"
          : remainingMissAllowance === 1
            ? "warn"
            : "safe";
    return {
      targetPercent: pct,
      totalSessions: N,
      totalSource,
      knownElapsed,
      requiredSessions,
      maxAllowedMisses,
      missedSoFar,
      remainingMissAllowance,
      remainingSessions,
      neededMoreSessions,
      maxPossibleAttended,
      maxPossibleRate,
      achieved,
      impossible,
      planState
    };
  }

  const planState = achieved ? "achieved" : "tracking";
  return {
    targetPercent: pct,
    totalSessions: N,
    totalSource,
    knownElapsed,
    requiredSessions,
    maxAllowedMisses,
    missedSoFar: null,
    remainingMissAllowance: null,
    remainingSessions: null,
    neededMoreSessions,
    maxPossibleAttended: null,
    maxPossibleRate: null,
    achieved,
    impossible: false,
    planState
  };
}

function sanitizeAttendanceRecord(rec) {
  if (!rec || typeof rec !== "object") return null;
  const sessionId = String(rec.sessionId || "").trim();
  if (!sessionId) return null;
  return {
    sessionId,
    date: typeof rec.date === "string" ? rec.date.trim() : "",
    time: typeof rec.time === "string" ? rec.time.trim() : "",
    category: rec.category === "lecture" ? "lecture" : "tutorial",
    group: typeof rec.group === "string" ? rec.group.trim() : "",
    eventName: typeof rec.eventName === "string" ? rec.eventName.trim() : "",
    status: "present",
    submittedAt: typeof rec.submittedAt === "string" ? rec.submittedAt.trim() : "",
    source: rec.source === "iattend" ? "iattend" : "ole"
  };
}

export function sanitizeAttendanceSnapshot(raw, fallbackKey = "") {
  if (!raw || typeof raw !== "object") return null;
  const key = String(raw.key || fallbackKey || "").trim();
  if (!key) return null;
  const courseCode = String(raw.courseCode || key).trim();
  const courseDisplay = String(raw.courseDisplay || courseCode).trim();
  const courseName = String(raw.courseName || courseDisplay).trim();
  const termCode = String(raw.termCode || "").trim();
  const progressUrl = raw.progressUrl ? (httpUrl(String(raw.progressUrl)) || "") : "";
  const courseUrl = raw.courseUrl ? (httpUrl(String(raw.courseUrl)) || "") : "";
  const records = Array.isArray(raw.records)
    ? raw.records.map(sanitizeAttendanceRecord).filter(Boolean).slice(0, 200)
    : [];
  return {
    key,
    courseCode,
    courseDisplay,
    courseName,
    termCode,
    progressUrl,
    courseUrl,
    records,
    syncedAt: Number.isFinite(raw.syncedAt) ? raw.syncedAt : 0,
    savedAt: Number.isFinite(raw.savedAt) ? raw.savedAt : Date.now()
  };
}

export function normalizeAttendanceArchive(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const folders = [];
  const seenIds = new Set();
  for (const f of Array.isArray(input.folders) ? input.folders : []) {
    if (folders.length >= MAX_ARCHIVE_FOLDERS) break;
    if (!f || typeof f !== "object") continue;
    const id = typeof f.id === "string" ? f.id.trim() : "";
    const name = typeof f.name === "string" ? f.name.trim().slice(0, 40) : "";
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);
    folders.push({ id, name, createdAt: Number.isFinite(f.createdAt) ? f.createdAt : 0 });
  }

  const courseFolders = {};
  if (input.courseFolders && typeof input.courseFolders === "object") {
    for (const [k, fid] of Object.entries(input.courseFolders)) {
      if (typeof k === "string" && k.trim() && typeof fid === "string" && seenIds.has(fid)) {
        courseFolders[k.trim()] = fid;
      }
    }
  }

  const deletedKeys = {};
  if (input.deletedKeys && typeof input.deletedKeys === "object") {
    for (const [k, at] of Object.entries(input.deletedKeys)) {
      if (typeof k === "string" && k.trim() && at && !courseFolders[k.trim()]) {
        deletedKeys[k.trim()] = Number.isFinite(at) ? at : Date.now();
      }
    }
  }

  const snapshots = {};
  if (input.snapshots && typeof input.snapshots === "object") {
    for (const [k, snap] of Object.entries(input.snapshots)) {
      const cleanKey = String(k || "").trim();
      if (!cleanKey || (!courseFolders[cleanKey] && !deletedKeys[cleanKey])) continue;
      const sanitized = sanitizeAttendanceSnapshot(snap, cleanKey);
      if (sanitized) snapshots[cleanKey] = sanitized;
    }
  }

  return { folders, courseFolders, deletedKeys, snapshots };
}

export function extractCourseAttendanceMeta(html, course = null, origin = "https://iole.hkmu.edu.hk") {
  const source = typeof html === "string" ? html : "";
  const dbidMatch = source.match(/data-url=["'][^"']*(?:[?&]|&amp;)dbid=([0-9A-Fa-f]{12,32})/i)
    || source.match(/var\s+dbid\s*=\s*["']([0-9A-Fa-f]{12,32})["']/i)
    || source.match(/(?:[?&]|&amp;)dbid=([0-9A-Fa-f]{12,32})/i);
  const dbid = dbidMatch ? dbidMatch[1].toUpperCase() : "";

  const termMatch = source.match(/var\s+termcode\s*=\s*["']([^"']+)["']/i)
    || source.match(/[?&](?:amp;)?term(?:code)?=([0-9A-Za-z]+)/i);
  const termCode = String(course?.termCode || termMatch?.[1] || "").trim();

  const codeMatch = source.match(/var\s+coursecode\s*=\s*["']([^"']+)["']/i)
    || source.match(/[?&](?:amp;)?coursecode=([0-9A-Za-z]+)/i);
  const courseCode = String(course?.courseCode || codeMatch?.[1] || "").trim();

  let rawUrl = "";
  if (dbid && termCode && courseCode) {
    rawUrl = `${origin}/ismart/grading.nsf/my_attendance?readform&termcode=${encodeURIComponent(termCode)}&coursecode=${encodeURIComponent(courseCode)}&dbid=${encodeURIComponent(dbid)}`;
  } else if (course?.url) {
    rawUrl = `${String(course.url).replace(/\/+$/, "")}/stu_attendance?openpage&student=y&`;
  }

  return {
    dbid,
    termCode,
    courseCode,
    progressUrl: rawUrl ? (httpUrl(rawUrl) || "") : ""
  };
}

export function buildAttendanceApiUrls(meta, userId, origin = "https://iole.hkmu.edu.hk") {
  const sid = String(userId || "").trim();
  const dbid = String(meta?.dbid || "").trim();
  const courseCode = String(meta?.courseCode || "").trim();
  const termCode = String(meta?.termCode || "").trim();

  const oleUrl = dbid && sid
    ? `${origin}/ismart/coursedb_share.nsf/StuAttendList_multi?open=1&sid=${encodeURIComponent(sid)}&tgp=&lgp=&dbid=${encodeURIComponent(dbid)}`
    : "";
  const iattendUrl = courseCode && termCode && sid
    ? `https://iattend.hkmu.edu.hk/attendance/api/student_list?course_code=${encodeURIComponent(courseCode)}&term_code=${encodeURIComponent(termCode)}&group=&sid=${encodeURIComponent(sid)}&dbid=48258966002AA97B`
    : "";

  return { oleUrl, iattendUrl };
}

function normalizeIsoDate(raw, baseId = "") {
  const text = String(raw || "").trim();
  const ymd = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    const candidate = `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
    if (isDate(candidate)) return candidate;
  }
  const parsed = Date.parse(text);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    const candidate = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    if (isDate(candidate)) return candidate;
  }
  const fromId = String(baseId || "").match(/-(\d{4})(\d{2})(\d{2})(?:-|$)/);
  if (fromId) {
    const candidate = `${fromId[1]}-${fromId[2]}-${fromId[3]}`;
    if (isDate(candidate)) return candidate;
  }
  return "";
}

function formatClockToken(token) {
  const cleaned = String(token || "").trim();
  if (!cleaned) return "";
  if (/^\d{4}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}:${cleaned.slice(2)}`;
  }
  const match = cleaned.match(/^(\d{1,2}):(\d{2})$/);
  if (match) return `${match[1].padStart(2, "0")}:${match[2]}`;
  return cleaned;
}

function normalizeClassTime(raw, baseId = "") {
  const text = String(raw || "").replace(/\s+/g, "").trim();
  if (text) {
    const parts = text.split(/[-–]/).filter(Boolean).map(formatClockToken);
    if (parts.length) return parts.join(" - ");
  }
  const fromId = String(baseId || "").match(/-(\d{1,2}:\d{2})$/);
  if (fromId) return formatClockToken(fromId[1]);
  return "";
}

function compareRecordsDesc(a, b) {
  const d = String(b.date || "").localeCompare(String(a.date || ""));
  if (d !== 0) return d;
  const t = String(b.time || "").localeCompare(String(a.time || ""));
  if (t !== 0) return t;
  return String(b.sessionId || "").localeCompare(String(a.sessionId || ""));
}

export function parseStuAttendListJson(payload, { courseCode = "", isIattend = false } = {}) {
  const result = payload?.result;
  if (!result || typeof result !== "object" || Array.isArray(result)) return [];

  const checkNormal = CHECK_NORMAL_COURSES.has(String(courseCode || "").trim().toLowerCase());
  const bySession = new Map();

  for (const [activityKey, cldata] of Object.entries(result)) {
    if (!cldata || typeof cldata !== "object") continue;
    if (!isIattend && !/^[LTP]/i.test(activityKey)) continue;

    const lastDash = activityKey.lastIndexOf("-");
    const baseId = lastDash > 0 ? activityKey.slice(0, lastDash) : activityKey;
    const suffix = lastDash > 0 ? activityKey.slice(lastDash + 1).toLowerCase() : "n";

    const submitted = cldata.submitted && typeof cldata.submitted === "object" ? cldata.submitted : {};
    const submittedAt = String(submitted.st || submitted.dt || "").trim();
    const rawStatus = String(submitted.status || "").trim().toLowerCase();

    let isPresent = false;
    if (isIattend) {
      isPresent = Boolean(submittedAt) || rawStatus === "present";
    } else if (checkNormal && suffix === "n") {
      isPresent = Boolean(submittedAt) && rawStatus !== "absent";
    } else {
      isPresent = Boolean(submittedAt);
    }
    if (!isPresent) continue;

    const date = normalizeIsoDate(cldata.classdate, baseId);
    const time = normalizeClassTime(cldata.classtime, baseId);
    const rawEvent = String(cldata.eventname || "").replace(/\(\s*Full\s*Time\s*\)/gi, "").trim();
    const category = /^L/i.test(baseId) || /lecture/i.test(rawEvent) ? "lecture" : "tutorial";
    const group = String(submitted.gp || "").trim() || (baseId.includes("-") ? baseId.split("-")[0] : baseId);
    const eventName = rawEvent || (category === "lecture" ? "Lecture" : "Tutorial");

    const existing = bySession.get(baseId);
    if (existing) {
      if (submittedAt && (!existing.submittedAt || submittedAt < existing.submittedAt)) {
        existing.submittedAt = submittedAt;
      }
      if (!existing.date && date) existing.date = date;
      if (!existing.time && time) existing.time = time;
      if (isIattend) existing.source = "iattend";
      continue;
    }

    bySession.set(baseId, {
      sessionId: baseId,
      date,
      time,
      category,
      group,
      eventName,
      status: "present",
      submittedAt,
      source: isIattend ? "iattend" : "ole"
    });
  }

  return [...bySession.values()].sort(compareRecordsDesc);
}

export function mergeAttendanceRecords(oleRecords = [], iattendRecords = []) {
  const byId = new Map();
  const bySlot = new Set();

  const ingest = record => {
    if (!record || typeof record !== "object") return;
    const sessionId = String(record.sessionId || "").trim();
    if (!sessionId) return;
    const slotKey = record.date
      ? `${record.category || "tutorial"}|${record.date}|${String(record.time || "").slice(0, 5)}`
      : "";

    if (byId.has(sessionId)) {
      const prev = byId.get(sessionId);
      if (record.submittedAt && (!prev.submittedAt || record.submittedAt < prev.submittedAt)) {
        prev.submittedAt = record.submittedAt;
      }
      if (!prev.date && record.date) prev.date = record.date;
      if (!prev.time && record.time) prev.time = record.time;
      return;
    }
    if (slotKey && bySlot.has(slotKey)) return;

    byId.set(sessionId, { ...record });
    if (slotKey) bySlot.add(slotKey);
  };

  for (const r of Array.isArray(oleRecords) ? oleRecords : []) ingest(r);
  for (const r of Array.isArray(iattendRecords) ? iattendRecords : []) ingest(r);

  return [...byId.values()].sort(compareRecordsDesc);
}

export function classifyCourseCategory(courseName) {
  const text = String(courseName || "").trim();
  if (/\bL\d+\b/i.test(text) || /lecture/i.test(text)) return "lecture";
  return "tutorial";
}

export function countScheduledSessionsForCourse(entries, now = Date.now(), timeZone = "Asia/Hong_Kong") {
  const list = Array.isArray(entries) ? entries : [];
  const today = zonedParts(now, timeZone).date;
  const sessionMap = new Map();
  let anyEntryHadStartDate = false;
  let partialOpenEnd = false;

  for (const entry of list) {
    if (!entry || !Array.isArray(entry.days) || !entry.days.length || !/^\d{2}:\d{2}$/.test(entry.time || "")) continue;
    const category = classifyCourseCategory(entry.name);

    let ranges = [];
    if (Array.isArray(entry.dateRanges) && entry.dateRanges.length) {
      ranges = entry.dateRanges.filter(r => r && isDate(r.start) && isDate(r.end) && r.start <= r.end);
      if (ranges.length) anyEntryHadStartDate = true;
    } else if (entry.startDate && isDate(entry.startDate) && entry.endDate && isDate(entry.endDate) && entry.startDate <= entry.endDate) {
      ranges = [{ start: entry.startDate, end: entry.endDate }];
      anyEntryHadStartDate = true;
    } else if (entry.startDate && isDate(entry.startDate)) {
      ranges = [{ start: entry.startDate, end: today >= entry.startDate ? today : entry.startDate }];
      anyEntryHadStartDate = true;
      partialOpenEnd = true;
    } else {
      continue;
    }

    const daySet = new Set(entry.days);
    for (const range of ranges) {
      let cur = range.start;
      for (let i = 0; i < MAX_RANGE_DAYS && cur <= range.end; i++) {
        const weekday = new Date(`${cur}T12:00:00Z`).getUTCDay();
        if (daySet.has(weekday)) {
          const slotKey = `${category}|${cur}|${entry.time}`;
          if (!sessionMap.has(slotKey)) {
            const startAt = zonedEpoch(cur, entry.time, timeZone);
            sessionMap.set(slotKey, {
              date: cur,
              time: entry.time,
              endTime: entry.endTime || "",
              category,
              name: entry.name || "",
              startAt,
              elapsed: startAt !== null && startAt <= now
            });
          }
        }
        cur = addDays(cur, 1);
      }
    }
  }

  const allSessions = [...sessionMap.values()].sort((a, b) =>
    b.date.localeCompare(a.date) || b.time.localeCompare(a.time)
  );
  const elapsedSessions = allSessions.filter(s => s.elapsed);

  let lecturePlanned = 0;
  let tutorialPlanned = 0;
  for (const s of allSessions) {
    if (s.category === "lecture") lecturePlanned++;
    else tutorialPlanned++;
  }

  let lectureElapsed = 0;
  let tutorialElapsed = 0;
  for (const s of elapsedSessions) {
    if (s.category === "lecture") lectureElapsed++;
    else tutorialElapsed++;
  }

  const firstDate = allSessions.length ? allSessions[allSessions.length - 1].date : "";
  const lastDate = allSessions.length ? allSessions[0].date : "";

  return {
    hasSchedule: list.length > 0,
    hasScheduleDates: anyEntryHadStartDate,
    totalPlanned: anyEntryHadStartDate && !partialOpenEnd ? allSessions.length : null,
    lecturePlanned: anyEntryHadStartDate && !partialOpenEnd ? lecturePlanned : null,
    tutorialPlanned: anyEntryHadStartDate && !partialOpenEnd ? tutorialPlanned : null,
    elapsed: elapsedSessions.length,
    lectureElapsed,
    tutorialElapsed,
    elapsedSessions: elapsedSessions.map(({ date, time, endTime, category, name }) => ({
      date,
      time,
      endTime,
      category,
      name
    })),
    firstDate,
    lastDate
  };
}

function approximateTermWindow(termCode) {
  const m = String(termCode || "").trim().match(/^(\d{2})(\d{2})$/);
  if (!m) return null;
  const year = 2000 + Number(m[1]);
  const code = m[2];
  if (code === "00") return { start: `${year}-01-01`, end: `${year}-05-31` };
  if (code === "02") return { start: `${year}-05-01`, end: `${year}-08-31` };
  if (code === "04") return { start: `${year}-08-15`, end: `${year}-12-31` };
  return null;
}

function scheduleOverlapsTerm(schedule, termCode) {
  const win = approximateTermWindow(termCode);
  if (!win || !schedule?.firstDate || !schedule?.lastDate) return true;
  return schedule.firstDate <= win.end && schedule.lastDate >= win.start;
}

export function buildAttendanceProgressView({
  courses = [],
  attendanceByCourse = {},
  attendanceArchive = null,
  attendanceTargets = {},
  scheduleCourses = [],
  now = Date.now(),
  timeZone = "Asia/Hong_Kong",
  lang = "zh-CN"
} = {}) {
  const archive = normalizeAttendanceArchive(attendanceArchive);
  const targets = normalizeAttendanceTargets(attendanceTargets);
  const folderNameById = new Map(archive.folders.map(f => [f.id, f.name]));
  const scheduleByKey = new Map();
  for (const item of Array.isArray(scheduleCourses) ? scheduleCourses : []) {
    if (item?.enabled === false) continue;
    const key = normalizeCourseColorKey(extractCourseCodeKey(item?.name));
    if (!key) continue;
    if (!scheduleByKey.has(key)) scheduleByKey.set(key, []);
    scheduleByKey.get(key).push(item);
  }

  const matchedScheduleKeys = new Set();
  const entryMap = new Map();
  const oleByCodeKey = new Map();

  for (const course of Array.isArray(courses) ? courses : []) {
    if (!course?.courseCode) continue;
    const codeKey = normalizeCourseColorKey(course.courseCode);
    const storeKey = course.termCode ? `${course.termCode}_${course.courseCode}` : course.courseCode;
    const att = attendanceByCourse?.[storeKey] || attendanceByCourse?.[course.courseCode] || null;
    const entry = {
      key: storeKey,
      courseCode: course.courseCode,
      courseDisplay: course.displayCode || course.courseCode,
      courseName: course.name || course.displayCode || course.courseCode,
      termCode: course.termCode || "",
      progressUrl: att?.progressUrl || "",
      courseUrl: course.url || "",
      records: Array.isArray(att?.records) ? att.records : [],
      syncedAt: Number(att?.syncedAt) || 0,
      source: "ole"
    };
    entryMap.set(storeKey, entry);
    if (codeKey) {
      if (!oleByCodeKey.has(codeKey)) oleByCodeKey.set(codeKey, []);
      oleByCodeKey.get(codeKey).push(entry);
    }
  }

  const scheduledEntries = new Map();
  for (const [codeKey, group] of oleByCodeKey.entries()) {
    const matchedEntries = scheduleByKey.get(codeKey);
    if (!matchedEntries?.length) continue;
    const probeSchedule = countScheduledSessionsForCourse(matchedEntries, now, timeZone);
    const sorted = [...group].sort((a, b) => String(b.termCode).localeCompare(String(a.termCode)));
    const target = sorted.find(e => scheduleOverlapsTerm(probeSchedule, e.termCode))
      || (group.length === 1 && !probeSchedule.hasScheduleDates ? sorted[0] : null);
    if (target) {
      scheduledEntries.set(target.key, { entries: matchedEntries, schedule: probeSchedule });
      matchedScheduleKeys.add(codeKey);
    }
  }

  for (const [codeKey, matchedEntries] of scheduleByKey.entries()) {
    if (matchedScheduleKeys.has(codeKey)) continue;
    const sampleName = String(matchedEntries[0]?.name || "").trim();
    const displayMatch = sampleName.match(/^([A-Z]{2,6}\s*[A-Z]?\d{3,5}[A-Z0-9]*)/i);
    const courseDisplay = displayMatch ? displayMatch[1].toUpperCase().replace(/\s+/g, " ") : sampleName;
    const courseCode = courseDisplay.replace(/\s+/g, "");
    const key = `schedule_${codeKey}`;
    const schedule = countScheduledSessionsForCourse(matchedEntries, now, timeZone);
    entryMap.set(key, {
      key,
      courseCode,
      courseDisplay,
      courseName: t("att.scheduleOnlySubtitle", {}, lang),
      termCode: "",
      progressUrl: "",
      courseUrl: "",
      records: [],
      syncedAt: 0,
      source: "schedule"
    });
    scheduledEntries.set(key, { entries: matchedEntries, schedule });
  }

  for (const key of new Set([...Object.keys(archive.courseFolders), ...Object.keys(archive.deletedKeys)])) {
    if (entryMap.has(key)) continue;
    const snap = archive.snapshots[key];
    if (snap) {
      entryMap.set(key, {
        key,
        courseCode: snap.courseCode,
        courseDisplay: snap.courseDisplay,
        courseName: snap.courseName,
        termCode: snap.termCode,
        progressUrl: snap.progressUrl,
        courseUrl: snap.courseUrl,
        records: Array.isArray(snap.records) ? snap.records : [],
        syncedAt: Number(snap.syncedAt) || 0,
        source: "snapshot"
      });
    } else {
      const splitIdx = key.indexOf("_");
      const termCode = splitIdx > 0 && /^\d{4}$/.test(key.slice(0, splitIdx)) ? key.slice(0, splitIdx) : "";
      const courseCode = termCode ? key.slice(splitIdx + 1) : key;
      entryMap.set(key, {
        key,
        courseCode,
        courseDisplay: courseCode,
        courseName: courseCode,
        termCode,
        progressUrl: "",
        courseUrl: "",
        records: [],
        syncedAt: 0,
        source: "snapshot"
      });
    }
  }

  const allItems = [];
  for (const entry of entryMap.values()) {
    const paired = scheduledEntries.get(entry.key);
    const schedule = paired?.schedule || countScheduledSessionsForCourse([], now, timeZone);
    const records = entry.records;
    const attendedCount = records.length;
    const lectureAttended = records.filter(r => r.category === "lecture").length;
    const tutorialAttended = records.filter(r => r.category !== "lecture").length;

    const missedSessions = [];
    if (schedule.hasScheduleDates && schedule.elapsed > 0) {
      for (const s of schedule.elapsedSessions) {
        const hit = records.some(r => r.date === s.date && r.category === s.category)
          || records.some(r => r.date === s.date);
        if (!hit) missedSessions.push(s);
      }
    }

    const rate = schedule.hasScheduleDates && schedule.elapsed > 0
      ? Math.min(100, Math.round((attendedCount / schedule.elapsed) * 100))
      : null;

    const target = targets[entry.key] || null;
    const plan = target ? computeAttendancePlan({
      targetPercent: target.targetPercent,
      totalOverride: target.totalOverride,
      totalPlanned: schedule.totalPlanned,
      hasScheduleDates: schedule.hasScheduleDates,
      elapsed: schedule.elapsed,
      attendedCount,
      rate
    }) : null;

    let status = "empty";
    if (schedule.hasScheduleDates && schedule.elapsed === 0 && (schedule.totalPlanned || 0) > 0) {
      status = "upcoming";
    } else if (rate !== null) {
      if (plan) {
        if (plan.planState === "impossible") status = "risk";
        else if (plan.planState === "achieved" || rate >= target.targetPercent) status = "good";
        else if (plan.planState === "tight" || rate >= target.targetPercent - 15) status = "warn";
        else status = "risk";
      } else {
        status = rate >= 80 ? "good" : rate >= 60 ? "warn" : "risk";
      }
    } else if (attendedCount > 0) {
      status = "ole_only";
    }

    const folderId = archive.courseFolders[entry.key] || "";
    const deleted = Boolean(archive.deletedKeys[entry.key]);

    allItems.push({
      ...entry,
      attendedCount,
      lectureAttended,
      tutorialAttended,
      schedule,
      missedSessions,
      rate,
      status,
      target,
      plan,
      folderId,
      folderName: folderId ? (folderNameById.get(folderId) || "") : "",
      deleted
    });
  }

  const statusRank = { risk: 0, warn: 1, good: 2, upcoming: 3, ole_only: 4, empty: 5 };
  const sortItems = list => list.sort((a, b) => {
    const ra = statusRank[a.status] ?? 9;
    const rb = statusRank[b.status] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.rate !== null && b.rate !== null && a.rate !== b.rate) return a.rate - b.rate;
    return String(a.courseDisplay || "").localeCompare(String(b.courseDisplay || ""));
  });

  const items = sortItems(allItems.filter(i => !i.deleted && !i.folderId));
  const archivedItems = sortItems(allItems.filter(i => !i.deleted && Boolean(i.folderId)));
  const deletedItems = allItems
    .filter(i => i.deleted)
    .sort((a, b) => (archive.deletedKeys[b.key] || 0) - (archive.deletedKeys[a.key] || 0) || String(a.courseDisplay || "").localeCompare(String(b.courseDisplay || "")));

  const activeItems = items.filter(i => i.schedule.hasScheduleDates && i.schedule.elapsed > 0);
  const totalAttended = items.reduce((sum, i) => sum + i.attendedCount, 0);
  const matchedAttended = activeItems.reduce((sum, i) => sum + i.attendedCount, 0);
  const totalElapsed = activeItems.reduce((sum, i) => sum + i.schedule.elapsed, 0);
  const missedCount = activeItems.reduce((sum, i) => sum + i.missedSessions.length, 0);
  const overallRate = totalElapsed > 0 ? Math.min(100, Math.round((matchedAttended / totalElapsed) * 100)) : null;

  const folders = archive.folders.map(f => ({
    ...f,
    courseCount: archivedItems.filter(i => i.folderId === f.id).length
  }));

  return {
    items,
    archivedItems,
    deletedItems,
    folders,
    summary: {
      courseCount: items.length,
      activeCourseCount: activeItems.length,
      totalAttended,
      matchedAttended,
      totalElapsed,
      overallRate,
      missedCount,
      atRiskTargetCount: items.filter(i => i.plan && (i.plan.planState === "impossible" || i.plan.planState === "tight")).length
    },
    archiveSummary: {
      folderCount: folders.length,
      archivedCount: archivedItems.length,
      deletedCount: deletedItems.length
    }
  };
}
