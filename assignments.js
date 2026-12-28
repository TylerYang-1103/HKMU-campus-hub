import { httpUrl, isDate, zonedEpoch } from "./time.js";
import { t } from "./i18n.js";

export const ASSIGNMENTS_KEY = "campusHubAssignments";
export const ASSIGNMENT_SETTINGS_KEY = "campusHubAssignmentSettings";
export const OLE_ORIGIN = "https://iole.hkmu.edu.hk";

export function emptyAssignmentsStore() {
  return {
    courses: [],
    oleItems: [],
    manualItems: [],
    courseNews: [],
    readNewsIds: {},
    attendanceByCourse: {},
    attendanceArchive: { folders: [], courseFolders: {}, deletedKeys: {}, snapshots: {} },
    attendanceTargets: {},
    overrides: {},
    notifiedKeys: {},
    lastSyncAt: 0,
    lastSyncStatus: "idle",
    lastSyncMessage: "",
    syncStats: { courseCount: 0, totalOle: 0, totalNews: 0, totalAttendanceRecords: 0, enrichedCourses: 0, failedCourses: 0 }
  };
}

export function emptyAssignmentSettings() {
  return {
    autoSyncEnabled: false,
    autoSyncIntervalHours: 6,
    enrichCourseDetails: true,
    showSubmitted: true,
    showHidden: false,
    notifyEnabled: true,
    notifyLeadHours: [72, 24, 3],
    notifyOverdue: true
  };
}

export function getUserIdType(userId) {
  if (typeof userId !== "string" || userId.length < 5 || !/^\d$/.test(userId.charAt(4))) return "A";
  return userId.charAt(4);
}

function normalizeKey(text) {
  return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function cleanText(raw) {
  return String(raw ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    });
}

function resolveSafeUrl(candidate, origin = OLE_ORIGIN) {
  if (!candidate || typeof candidate !== "string") return "";
  try {
    return httpUrl(new URL(candidate.trim(), origin).href) || "";
  } catch {
    return "";
  }
}

export function parseOleDueDate(raw, timeZone = "Asia/Hong_Kong") {
  const cleanedText = cleanText(raw);
  if (!cleanedText) return { dueAt: null, hasTime: false, dueDateText: "" };
  const match = cleanedText.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
  if (!match) return { dueAt: null, hasTime: false, dueDateText: cleanedText };
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  const year = match[3];
  const isoDate = `${year}-${month}-${day}`;
  if (!isDate(isoDate)) return { dueAt: null, hasTime: false, dueDateText: cleanedText };
  const hasTime = match[4] !== undefined;
  let timeStr = "23:59";
  if (hasTime) {
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      return { dueAt: null, hasTime: false, dueDateText: cleanedText };
    }
    timeStr = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  const dueAt = zonedEpoch(isoDate, timeStr, timeZone);
  return {
    dueAt,
    hasTime,
    dueDateText: hasTime ? `${isoDate} ${timeStr}` : isoDate
  };
}

export function extractParentUnid(tmalink) {
  if (!tmalink || typeof tmalink !== "string") return "";
  const match = tmalink.match(/ParentUNID=([0-9a-fA-F]{16,64})/i);
  return match ? match[1].toUpperCase() : "";
}

export function parseCoursesJson(payload, origin = OLE_ORIGIN) {
  if (!payload || !Array.isArray(payload.courses)) return [];
  const seen = new Set();
  const courses = [];
  for (const c of payload.courses) {
    if (!c || typeof c !== "object") continue;
    const courseCode = String(c.course_code || "").replace(/&/g, "").trim();
    if (!courseCode) continue;
    const termCode = String(c.termcode || "").trim();
    const key = `${termCode}_${courseCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const displayCode = String(c.course_code_display || courseCode).trim();
    const nameObj = c.course_name && typeof c.course_name === "object" ? c.course_name : null;
    const name = String(nameObj?.en || nameObj?.zht || (typeof c.course_name === "string" ? c.course_name : "") || displayCode).trim();
    const path = String(c.path || (termCode ? `course${termCode}` : "")).replace(/^\/+|\/+$/g, "");
    const isElipace = termCode.length >= 4 && termCode[2] === "5" && termCode[3] === "9";
    const fallbackCourseUrl = path ? `${origin}/${path}/${courseCode}.nsf` : "";
    const url = c.url && String(c.url).trim()
      ? resolveSafeUrl(String(c.url), origin)
      : resolveSafeUrl(fallbackCourseUrl, origin);
    const ftMainUrl = !isElipace && path && courseCode
      ? resolveSafeUrl(`/${path}/${courseCode.toLowerCase()}.nsf/ft_main?ReadForm`, origin)
      : "";
    const baseCourseUrl = !isElipace && path && courseCode
      ? (url && url.startsWith(`${origin}/`) ? url.replace(/\/+$/, "") : `${origin}/${path}/${courseCode}.nsf`)
      : "";
    const newsApiUrl = baseCourseUrl
      ? resolveSafeUrl(`${baseCourseUrl}/JSON/CourseData?OpenAgent&type=news&start=1&count=20`, origin)
      : "";
    courses.push({
      courseCode,
      displayCode,
      name,
      termCode,
      path,
      isElipace,
      url,
      ftMainUrl,
      newsApiUrl
    });
  }
  return courses;
}

export function parseTmaStudentJson(payload, courses = [], origin = OLE_ORIGIN, timeZone = "Asia/Hong_Kong") {
  if (!payload || !Array.isArray(payload.assignments)) return [];
  const courseList = Array.isArray(courses) ? courses : [];
  const byTermCode = new Map(courseList.map(c => [`${c.termCode}_${c.courseCode}`, c]));
  const byCode = new Map(courseList.map(c => [c.courseCode, c]));
  const items = [];
  const seenIds = new Set();

  for (const courseObj of payload.assignments) {
    if (!courseObj || typeof courseObj !== "object") continue;
    const courseCode = String(courseObj.coursecode || "").replace(/&/g, "").trim();
    const termCode = String(courseObj.termcode || "").trim();
    if (!courseCode) continue;
    const matchedCourse = byTermCode.get(`${termCode}_${courseCode}`) || byCode.get(courseCode) || null;
    const canSubmitOnlineCourse = String(courseObj.studentsubmitAS) === "1";

    for (const key of Object.keys(courseObj)) {
      const value = courseObj[key];
      if (!value || typeof value !== "object" || !Object.prototype.hasOwnProperty.call(value, "AssType")) continue;
      const assType = String(value.AssType || "").trim();
      if (!assType || assType.toUpperCase() === "SAMPLE") continue;
      const title = cleanText(decodeHtmlEntities(value.AssTitle || ""));
      if (!title) continue;
      const unid = extractParentUnid(value.tmalink);
      const { dueAt, hasTime, dueDateText } = parseOleDueDate(value.duedate, timeZone);
      const submittedAtText = value.as_submitdate ? cleanText(value.as_submitdate) : "";
      const submitted = Boolean(submittedAtText);
      const submitUrl = canSubmitOnlineCourse && String(value.AssOnlineSubmission) === "1" && value.tmalink
        ? resolveSafeUrl(`/course${termCode}/${courseCode}_tma.nsf/${String(value.tmalink).replace(/^\/+/, "")}`, origin)
        : "";
      const id = `ole:${termCode}:${courseCode}:${unid || normalizeKey(title)}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const courseUrl = matchedCourse?.url || (termCode ? resolveSafeUrl(`/course${termCode}/${courseCode}.nsf`, origin) : "");
      items.push({
        source: "ole",
        id,
        courseCode,
        courseDisplay: matchedCourse?.displayCode || courseCode,
        courseName: matchedCourse?.name || courseCode,
        termCode,
        title,
        type: assType,
        dueAt,
        dueDateText,
        hasTime,
        submitted,
        submittedAtText,
        unid,
        weight: "",
        courseUrl,
        submitUrl,
        questionUrl: "",
        fromCoursePageOnly: false
      });
    }
  }
  return items;
}

function parseJsStringArgs(argText) {
  const args = [];
  let i = 0;
  const len = argText.length;
  while (i < len) {
    while (i < len && /[\s,]/.test(argText[i])) i++;
    if (i >= len) break;
    const ch = argText[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let out = "";
      while (i < len) {
        const c = argText[i];
        if (c === "\\" && i + 1 < len) {
          const next = argText[i + 1];
          if (next === "n") out += "\n";
          else if (next === "r") out += "\r";
          else if (next === "t") out += "\t";
          else out += next;
          i += 2;
          continue;
        }
        if (c === quote) {
          i++;
          break;
        }
        out += c;
        i++;
      }
      args.push(out);
    } else {
      const start = i;
      while (i < len && argText[i] !== ",") i++;
      args.push(argText.slice(start, i).trim());
    }
    while (i < len && /\s/.test(argText[i])) i++;
    if (argText[i] === ",") i++;
  }
  return args;
}

export function parseCourseFtMainHtml(html, course, origin = OLE_ORIGIN, timeZone = "Asia/Hong_Kong") {
  if (typeof html !== "string" || !html) return [];
  const tmaDbMatch = html.match(/var\s+TMADBurl\s*=\s*["']([^"']+)["']/);
  const fallbackTmaDb = course?.path && course?.courseCode
    ? `/${course.path}/${course.courseCode.toLowerCase()}_tma.nsf/`
    : "";
  const tmaDbUrl = tmaDbMatch ? tmaDbMatch[1].trim() : fallbackTmaDb;

  const entries = [];
  const startRegex = /menu\s*\[\s*id\+\+\s*\]\s*=\s*new\s+Array\s*\(/g;
  let match;
  while ((match = startRegex.exec(html)) !== null) {
    let pos = startRegex.lastIndex;
    let inQuote = null;
    let closedAt = -1;
    while (pos < html.length) {
      const ch = html[pos];
      if (inQuote) {
        if (ch === "\\" && pos + 1 < html.length) {
          pos += 2;
          continue;
        }
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") inQuote = ch;
        else if (ch === ")") {
          closedAt = pos;
          break;
        } else if (ch === "\n" || ch === "\r") {
          break;
        }
      }
      pos++;
    }
    if (closedAt === -1) continue;
    const fields = parseJsStringArgs(html.slice(startRegex.lastIndex, closedAt));
    startRegex.lastIndex = closedAt + 1;
    if (fields.length < 9) continue;

    const [kind, tmaType, tmaNum, tmaInfo, rawTitle, rawWeight, rawDue, rawDocId, tmaLock] = fields;
    if (kind !== "question") continue;
    if (String(tmaType || "").toUpperCase() === "SAMPLE") continue;
    if (tmaInfo === "infor") continue;
    if (tmaLock === "N") continue;
    const title = cleanText(decodeHtmlEntities(rawTitle));
    if (!title) continue;
    const docId = String(rawDocId || "").trim();
    const unid = docId.toUpperCase();
    const weight = String(rawWeight || "").trim();
    const { dueAt, hasTime, dueDateText } = parseOleDueDate(rawDue, timeZone);
    const questionUrl = docId && tmaDbUrl
      ? resolveSafeUrl(`${tmaDbUrl.replace(/\/?$/, "/")}news_viewlist/${docId}?OpenDocument`, origin)
      : "";
    entries.push({
      unid,
      type: String(tmaType || "").trim(),
      num: String(tmaNum || "").trim(),
      title,
      weight,
      dueAt,
      dueDateText,
      hasTime,
      questionUrl
    });
  }
  return entries;
}

export function mergeOleAssignments(tmaItems = [], courseFtMap = {}, courses = [], origin = OLE_ORIGIN, timeZone = "Asia/Hong_Kong") {
  const merged = tmaItems.map(item => ({ ...item }));
  const seenIds = new Set(merged.map(item => item.id));
  const byCourseUnid = new Map();
  const byCourseTitle = new Map();
  const courseLookup = new Map((courses || []).map(c => [`${c.termCode}_${c.courseCode}`, c]));

  for (const item of merged) {
    const courseKey = `${item.termCode}_${item.courseCode}`;
    if (item.unid) byCourseUnid.set(`${courseKey}|${item.unid.toUpperCase()}`, item);
    byCourseTitle.set(`${courseKey}|${normalizeKey(item.title)}`, item);
  }

  for (const [courseKey, entries] of Object.entries(courseFtMap || {})) {
    if (!Array.isArray(entries)) continue;
    const course = courseLookup.get(courseKey);
    const [fallbackTerm, ...restCode] = courseKey.split("_");
    const termCode = course?.termCode ?? fallbackTerm ?? "";
    const courseCode = course?.courseCode ?? restCode.join("_");
    if (!courseCode) continue;

    for (const entry of entries) {
      const unid = String(entry.unid || "").toUpperCase();
      const titleKey = normalizeKey(entry.title);
      const existing = (unid && byCourseUnid.get(`${courseKey}|${unid}`)) || byCourseTitle.get(`${courseKey}|${titleKey}`);
      if (existing) {
        if (entry.weight) existing.weight = String(entry.weight).trim();
        if (entry.questionUrl) existing.questionUrl = resolveSafeUrl(entry.questionUrl, origin);
        continue;
      }
      const id = `ole:${termCode}:${courseCode}:${unid || titleKey}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const parsedDue = entry.dueAt !== undefined
        ? { dueAt: entry.dueAt, hasTime: Boolean(entry.hasTime), dueDateText: entry.dueDateText || "" }
        : parseOleDueDate(entry.dueDateText || "", timeZone);
      const newItem = {
        source: "ole",
        id,
        courseCode,
        courseDisplay: course?.displayCode || courseCode,
        courseName: course?.name || courseCode,
        termCode,
        title: entry.title,
        type: entry.type || "Assign",
        dueAt: parsedDue.dueAt,
        dueDateText: parsedDue.dueDateText,
        hasTime: parsedDue.hasTime,
        submitted: false,
        submittedAtText: "",
        unid,
        weight: String(entry.weight || "").trim(),
        courseUrl: course?.url || (termCode ? resolveSafeUrl(`/course${termCode}/${courseCode}.nsf`, origin) : ""),
        submitUrl: "",
        questionUrl: entry.questionUrl ? resolveSafeUrl(entry.questionUrl, origin) : "",
        fromCoursePageOnly: true
      };
      merged.push(newItem);
      if (unid) byCourseUnid.set(`${courseKey}|${unid}`, newItem);
      byCourseTitle.set(`${courseKey}|${titleKey}`, newItem);
    }
  }

  return merged;
}

export function validateManualAssignment(input, timeZone = "Asia/Hong_Kong", lang = "zh-CN") {
  if (!input || typeof input !== "object") throw new Error(t("err.invalidAssContent", {}, lang));
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > 120) throw new Error(t("err.invalidAssTitle", {}, lang));
  const courseCode = typeof input.courseCode === "string" ? input.courseCode.trim() : "";
  if (courseCode.length > 30) throw new Error(t("err.invalidAssCourse", {}, lang));
  const weight = typeof input.weight === "string" ? input.weight.trim() : "";
  if (weight.length > 20) throw new Error(t("err.invalidAssWeight", {}, lang));
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (note.length > 300) throw new Error(t("err.invalidAssNote", {}, lang));
  const rawUrl = typeof input.url === "string" ? input.url.trim() : "";
  let url = "";
  if (rawUrl) {
    url = httpUrl(rawUrl) || "";
    if (!url) throw new Error(t("err.invalidAssUrl", {}, lang));
  }
  const rawDate = typeof input.dueDate === "string" ? input.dueDate.trim() : "";
  const rawTime = typeof input.dueTime === "string" ? input.dueTime.trim() : "";
  let dueDate = "";
  let dueTime = "";
  let dueAt = null;
  let hasTime = false;
  let dueDateText = "";
  if (rawDate) {
    if (!isDate(rawDate)) throw new Error(t("err.invalidAssDueDate", {}, lang));
    dueDate = rawDate;
    if (rawTime) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime)) throw new Error(t("err.invalidAssDueTime", {}, lang));
      dueTime = rawTime;
      hasTime = true;
      dueDateText = `${dueDate} ${dueTime}`;
    } else {
      dueTime = "23:59";
      hasTime = false;
      dueDateText = dueDate;
    }
    dueAt = zonedEpoch(dueDate, dueTime, timeZone);
  }
  const id = typeof input.id === "string" && input.id.trim()
    ? input.id.trim()
    : `manual:${crypto.randomUUID()}`;
  const now = Date.now();
  return {
    id,
    source: "manual",
    courseCode,
    courseDisplay: courseCode || t("common.custom", {}, lang),
    courseName: courseCode || t("common.manualAdded", {}, lang),
    termCode: "",
    title,
    type: "Manual",
    dueDate,
    dueTime: dueDate ? dueTime : "",
    dueAt,
    dueDateText,
    hasTime,
    weight,
    url,
    note,
    submitted: false,
    submittedAtText: "",
    createdAt: Number(input.createdAt) || now,
    updatedAt: now
  };
}

export function validateAssignmentSettings(input, lang = "zh-CN") {
  if (!input || typeof input !== "object") throw new Error(t("err.invalidAssSettings", {}, lang));
  const hours = Number(input.autoSyncIntervalHours);
  if (!Number.isInteger(hours) || hours < 1 || hours > 24) {
    throw new Error(t("err.invalidSyncHours", {}, lang));
  }
  let notifyLeadHours = [72, 24, 3];
  if (input.notifyLeadHours !== undefined) {
    if (!Array.isArray(input.notifyLeadHours) || input.notifyLeadHours.length > 8) {
      throw new Error(t("err.invalidNotifyList", {}, lang));
    }
    const normalized = input.notifyLeadHours.map(value => {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 720) {
        throw new Error(t("err.invalidNotifyHour", {}, lang));
      }
      return n;
    });
    notifyLeadHours = [...new Set(normalized)].sort((a, b) => b - a);
  }
  return {
    autoSyncEnabled: Boolean(input.autoSyncEnabled),
    autoSyncIntervalHours: hours,
    enrichCourseDetails: input.enrichCourseDetails !== false,
    showSubmitted: input.showSubmitted !== false,
    showHidden: Boolean(input.showHidden),
    notifyEnabled: input.notifyEnabled !== false,
    notifyLeadHours,
    notifyOverdue: input.notifyOverdue !== false
  };
}

function formatCountdown(dueAt, now, done, submitted, lang = "zh-CN") {
  if (done) return submitted ? t("ass.countdown.submitted", {}, lang) : t("ass.countdown.done", {}, lang);
  if (dueAt === null || !Number.isFinite(dueAt)) return t("ass.countdown.noDate", {}, lang);
  const diff = dueAt - now;
  if (diff < 0) {
    const absMinutes = Math.max(1, Math.floor(Math.abs(diff) / 60000));
    if (absMinutes < 60) return t("ass.countdown.overdueMin", { n: absMinutes }, lang);
    const absHours = Math.floor(absMinutes / 60);
    if (absHours < 48) return t("ass.countdown.overdueHour", { n: absHours }, lang);
    return t("ass.countdown.overdueDay", { n: Math.floor(absHours / 24) }, lang);
  }
  const minutes = Math.max(1, Math.ceil(diff / 60000));
  if (minutes < 60) return t("ass.countdown.leftMin", { n: minutes }, lang);
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return t("ass.countdown.leftHour", { n: hours }, lang);
  return t("ass.countdown.leftDay", { n: Math.ceil(hours / 24) }, lang);
}

export function buildAssignmentViewList(store, now = Date.now(), lang = "zh-CN") {
  const safeStore = store || emptyAssignmentsStore();
  const overrides = safeStore.overrides && typeof safeStore.overrides === "object" ? safeStore.overrides : {};
  const combined = [
    ...(Array.isArray(safeStore.oleItems) ? safeStore.oleItems : []),
    ...(Array.isArray(safeStore.manualItems) ? safeStore.manualItems : [])
  ];

  const items = combined.map(item => {
    const override = overrides[item.id] || {};
    const submitted = Boolean(item.submitted);
    const manualDone = Boolean(override.done);
    const done = submitted || manualDone;
    const hidden = Boolean(override.hidden);
    const note = typeof override.note === "string" ? override.note : (item.note || "");
    const dueAt = Number.isFinite(item.dueAt) ? item.dueAt : null;

    let urgency = "nodate";
    if (done) urgency = "done";
    else if (dueAt !== null) {
      const diff = dueAt - now;
      if (diff < 0) urgency = "overdue";
      else if (diff <= 72 * 3600_000) urgency = "urgent";
      else if (diff <= 14 * 86400_000) urgency = "upcoming";
      else urgency = "later";
    }

    return {
      ...item,
      dueAt,
      submitted,
      manualDone,
      done,
      hidden,
      note,
      urgency,
      countdownText: formatCountdown(dueAt, now, done, submitted, lang)
    };
  });

  items.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (!a.done) {
      const ta = a.dueAt ?? Infinity;
      const tb = b.dueAt ?? Infinity;
      if (ta !== tb) return ta - tb;
    } else {
      const ta = a.dueAt ?? 0;
      const tb = b.dueAt ?? 0;
      if (ta !== tb) return tb - ta;
    }
    return String(a.title || "").localeCompare(String(b.title || ""));
  });

  let pendingCount = 0;
  let overdueCount = 0;
  let urgentCount = 0;
  let doneCount = 0;
  let hiddenCount = 0;
  let totalVisible = 0;

  for (const item of items) {
    if (item.hidden) {
      hiddenCount++;
      continue;
    }
    totalVisible++;
    if (item.done) doneCount++;
    else {
      pendingCount++;
      if (item.urgency === "overdue") overdueCount++;
      else if (item.urgency === "urgent") urgentCount++;
    }
  }

  return {
    items,
    summary: { pendingCount, overdueCount, urgentCount, doneCount, hiddenCount, totalVisible }
  };
}

export function findDueNotifications(store, settings, now = Date.now(), lang = "zh-CN") {
  if (!settings?.notifyEnabled) return [];
  const { items } = buildAssignmentViewList(store, now, lang);
  const notifiedKeys = store?.notifiedKeys && typeof store.notifiedKeys === "object" ? store.notifiedKeys : {};
  const leadHoursAsc = [...new Set(Array.isArray(settings.notifyLeadHours) ? settings.notifyLeadHours : [])]
    .filter(h => Number.isInteger(h) && h >= 1 && h <= 720)
    .sort((a, b) => a - b);
  const results = [];

  for (const item of items) {
    if (item.done || item.hidden || item.dueAt === null) continue;
    const courseLabel = item.courseDisplay || t("common.custom", {}, lang);
    if (item.dueAt < now) {
      if (settings.notifyOverdue === false) continue;
      if (now - item.dueAt > 48 * 3600_000) continue;
      const key = `${item.id}|overdue`;
      if (notifiedKeys[key]) continue;
      results.push({
        key,
        markKeys: [key, ...leadHoursAsc.map(h => `${item.id}|h:${h}`)],
        item,
        threshold: "overdue",
        title: t("ass.notify.overdueTitle", { course: courseLabel }, lang),
        message: t("ass.notify.overdueMsg", { title: item.title, countdown: item.countdownText }, lang)
      });
      continue;
    }

    const hoursLeft = (item.dueAt - now) / 3600_000;
    const matched = leadHoursAsc.find(h => hoursLeft <= h);
    if (matched === undefined) continue;
    const key = `${item.id}|h:${matched}`;
    if (notifiedKeys[key]) continue;
    const markKeys = leadHoursAsc.filter(h => h >= matched).map(h => `${item.id}|h:${h}`);
    const label = matched >= 24 && matched % 24 === 0
      ? t("ass.notify.labelDays", { n: matched / 24 }, lang)
      : t("ass.notify.labelHours", { n: matched }, lang);
    results.push({
      key,
      markKeys,
      item,
      threshold: `h:${matched}`,
      title: t("ass.notify.dueTitle", { label, course: courseLabel }, lang),
      message: t("ass.notify.dueMsg", { title: item.title, countdown: item.countdownText }, lang)
    });
  }
  return results;
}

export function pruneNotifiedKeys(notifiedKeys, now = Date.now()) {
  if (!notifiedKeys || typeof notifiedKeys !== "object") return {};
  const kept = {};
  for (const [key, at] of Object.entries(notifiedKeys)) {
    if (Number.isFinite(at) && now - at < 30 * 86400_000) kept[key] = at;
  }
  return kept;
}

export function parseOleNewsDate(raw, timeZone = "Asia/Hong_Kong") {
  const cleaned = cleanText(decodeHtmlEntities(raw));
  if (!cleaned) return { publishedAt: null, publishedText: "" };

  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(cleaned)) {
    const ms = Date.parse(cleaned.replace(" ", "T"));
    if (Number.isFinite(ms)) {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
      }).formatToParts(ms);
      const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
      return {
        publishedAt: ms,
        publishedText: `${map.year}-${map.month}-${map.day} ${map.hour}:${map.minute}`
      };
    }
  }

  let match = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (match) {
    const isoDate = `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
    if (!isDate(isoDate)) return { publishedAt: null, publishedText: cleaned };
    if (match[4] !== undefined) {
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      const second = match[6] !== undefined ? Number(match[6]) : 0;
      if (hour > 23 || minute > 59 || second > 59) return { publishedAt: null, publishedText: cleaned };
      const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      const base = zonedEpoch(isoDate, hhmm, timeZone);
      return {
        publishedAt: Number.isFinite(base) ? base + second * 1000 : null,
        publishedText: `${isoDate} ${hhmm}`
      };
    }
    const base = zonedEpoch(isoDate, "00:00", timeZone);
    return { publishedAt: Number.isFinite(base) ? base : null, publishedText: isoDate };
  }

  match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (match) {
    const isoDate = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
    if (!isDate(isoDate)) return { publishedAt: null, publishedText: cleaned };
    if (match[4] !== undefined) {
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      const second = match[6] !== undefined ? Number(match[6]) : 0;
      if (hour > 23 || minute > 59 || second > 59) return { publishedAt: null, publishedText: cleaned };
      const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      const base = zonedEpoch(isoDate, hhmm, timeZone);
      return {
        publishedAt: Number.isFinite(base) ? base + second * 1000 : null,
        publishedText: `${isoDate} ${hhmm}`
      };
    }
    const base = zonedEpoch(isoDate, "00:00", timeZone);
    return { publishedAt: Number.isFinite(base) ? base : null, publishedText: isoDate };
  }

  return { publishedAt: null, publishedText: cleaned };
}

export function stripHtmlToParagraphs(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return "";
  const withoutDangerous = rawHtml
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  const withBreaks = withoutDangerous
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(?:p|div|tr|h[1-6]|li|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(withBreaks).replace(/\r\n?/g, "\n");
  const lines = decoded.split("\n").map(line => line.replace(/[ \t\f\v]+/g, " ").trim());
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function detectNewsHighlights(title = "", bodyText = "", lang = "zh-CN") {
  const hay = `${title || ""}\n${bodyText || ""}`;
  const tags = [];
  if (/\b(test|quiz|mid-?term|midterm|final\s*exam|exam(ination)?|assessment\s*scope|revision|mock\s*test)\b|测验|期中|期末|考试|考核范围/i.test(hay)) {
    tags.push({ type: "exam", label: t("news.tag.exam", {}, lang) });
  }
  if (/\b(make-?up|makeup|reschedul|cancel(l?ed)?|venue|room\s*change|playback|recording)\b|补课|调课|停课|回放/i.test(hay)) {
    tags.push({ type: "schedule", label: t("news.tag.schedule", {}, lang) });
  }
  if (/\b(deadline|due\s*date|extension|extended|submission|logbook|assignment|tma|project)\b|截止|延期|提交/i.test(hay)) {
    tags.push({ type: "deadline", label: t("news.tag.deadline", {}, lang) });
  }
  return tags;
}

export function parseCourseNewsJson(payload, course, origin = OLE_ORIGIN, timeZone = "Asia/Hong_Kong") {
  if (!payload || !Array.isArray(payload.course_news)) return [];
  const items = [];
  for (const entry of payload.course_news) {
    if (!entry || typeof entry !== "object") continue;
    if (entry.cm_lock === "N") continue;
    const title = cleanText(decodeHtmlEntities(entry.subject || ""));
    if (!title) continue;
    const bodyText = stripHtmlToParagraphs(entry.body || "");
    const singleLine = bodyText.replace(/\s+/g, " ").trim();
    const previewText = singleLine.length > 140 ? `${singleLine.slice(0, 140)}…` : singleLine;
    const { publishedAt, publishedText } = parseOleNewsDate(entry.last_modified || "", timeZone);
    const author = cleanText(decodeHtmlEntities(entry.author || ""));
    const attachments = [];
    if (Array.isArray(entry.attachment)) {
      for (const att of entry.attachment) {
        if (!att || typeof att !== "object") continue;
        const name = cleanText(decodeHtmlEntities(att.name || ""));
        const url = resolveSafeUrl(String(att.path || att.url || ""), origin);
        if (name && url) attachments.push({ name, url });
      }
    }
    const unid = String(entry.unid || entry.doc_id || entry.docid || "").trim().toUpperCase();
    const url = unid && course?.path && course?.courseCode
      ? resolveSafeUrl(`/${course.path}/${course.courseCode.toLowerCase()}.nsf/news_viewlist/${unid}?OpenDocument`, origin)
      : (course?.url || "");
    items.push({
      unid,
      title,
      bodyText,
      previewText,
      publishedAt,
      publishedText,
      author,
      attachments,
      url
    });
  }
  return items;
}

export function parseCourseFtMainNewsHtml(html, course, origin = OLE_ORIGIN, timeZone = "Asia/Hong_Kong") {
  if (typeof html !== "string" || !html) return [];
  const dbUrlMatch = html.match(/var\s+DBurl\s*=\s*["']([^"']+)["']/);
  const fallbackDb = course?.path && course?.courseCode
    ? `/${course.path}/${course.courseCode.toLowerCase()}.nsf/`
    : "";
  const dbUrl = dbUrlMatch ? dbUrlMatch[1].trim() : fallbackDb;

  const entries = [];
  const startRegex = /\[\s*["']coursenews["']\s*,/g;
  let match;
  while ((match = startRegex.exec(html)) !== null) {
    let pos = match.index + 1;
    let inQuote = null;
    let closedAt = -1;
    while (pos < html.length) {
      const ch = html[pos];
      if (inQuote) {
        if (ch === "\\" && pos + 1 < html.length) { pos += 2; continue; }
        if (ch === inQuote) inQuote = null;
      } else {
        if (ch === '"' || ch === "'") inQuote = ch;
        else if (ch === "]") { closedAt = pos; break; }
        else if (ch === "\n" || ch === "\r") break;
      }
      pos++;
    }
    if (closedAt === -1) continue;
    const fields = parseJsStringArgs(html.slice(match.index + 1, closedAt));
    startRegex.lastIndex = closedAt + 1;
    if (fields.length < 4) continue;
    const [kind, rawTitle, rawDate, rawDocId, lockFlag, , rawUid] = fields;
    if (kind !== "coursenews") continue;
    if (lockFlag === "N") continue;
    const title = cleanText(decodeHtmlEntities(rawTitle));
    if (!title) continue;
    const docId = String(rawDocId || "").trim();
    const unid = docId.toUpperCase();
    const { publishedAt, publishedText } = parseOleNewsDate(rawDate || "", timeZone);
    const url = docId && dbUrl
      ? resolveSafeUrl(`${dbUrl.replace(/\/?$/, "/")}news_viewlist/${docId}?OpenDocument`, origin)
      : (course?.url || "");
    entries.push({
      unid,
      uid: String(rawUid || "").trim(),
      title,
      publishedAt,
      publishedText,
      url
    });
  }
  return entries;
}

export function mergeCourseNews(jsonNewsMap = {}, ftNewsMap = {}, courses = [], origin = OLE_ORIGIN) {
  const courseLookup = new Map((courses || []).map(c => [`${c.termCode}_${c.courseCode}`, c]));
  const allKeys = new Set([
    ...Object.keys(jsonNewsMap || {}),
    ...Object.keys(ftNewsMap || {})
  ]);
  const merged = [];
  const seenIds = new Set();

  for (const courseKey of allKeys) {
    const course = courseLookup.get(courseKey);
    const [fallbackTerm, ...restCode] = courseKey.split("_");
    const termCode = course?.termCode ?? fallbackTerm ?? "";
    const courseCode = course?.courseCode ?? restCode.join("_");
    if (!courseCode) continue;

    const courseDisplay = course?.displayCode || courseCode;
    const courseName = course?.name || courseCode;
    const courseUrl = course?.url || (termCode ? resolveSafeUrl(`/course${termCode}/${courseCode}.nsf`, origin) : "");

    const items = [];
    const byUnid = new Map();
    const byTitle = new Map();

    const jsonList = Array.isArray(jsonNewsMap?.[courseKey]) ? jsonNewsMap[courseKey] : [];
    for (const entry of jsonList) {
      if (!entry?.title) continue;
      const unid = String(entry.unid || "").toUpperCase();
      const record = {
        courseCode,
        courseDisplay,
        courseName,
        termCode,
        unid,
        title: entry.title,
        bodyText: entry.bodyText || "",
        previewText: entry.previewText || "",
        publishedAt: Number.isFinite(entry.publishedAt) ? entry.publishedAt : null,
        publishedText: entry.publishedText || "",
        author: entry.author || "",
        attachments: Array.isArray(entry.attachments) ? entry.attachments : [],
        url: entry.url ? resolveSafeUrl(entry.url, origin) : courseUrl,
        courseUrl
      };
      items.push(record);
      if (unid) byUnid.set(unid, record);
      const tKey = normalizeKey(record.title);
      if (!byTitle.has(tKey)) byTitle.set(tKey, []);
      byTitle.get(tKey).push(record);
    }

    const ftList = Array.isArray(ftNewsMap?.[courseKey]) ? ftNewsMap[courseKey] : [];
    for (const entry of ftList) {
      if (!entry?.title) continue;
      const unid = String(entry.unid || "").toUpperCase();
      const tKey = normalizeKey(entry.title);
      const entryAt = Number.isFinite(entry.publishedAt) ? entry.publishedAt : null;

      let existing = unid ? byUnid.get(unid) : null;
      if (!existing) {
        const candidates = byTitle.get(tKey) || [];
        existing = candidates.find(cand => {
          if (cand.publishedAt === null || entryAt === null) return true;
          return Math.abs(cand.publishedAt - entryAt) <= 10 * 60_000;
        }) || null;
      }

      if (existing) {
        if (!existing.unid && unid) {
          existing.unid = unid;
          byUnid.set(unid, existing);
        }
        if (entry.url) existing.url = resolveSafeUrl(entry.url, origin);
        if (existing.publishedAt === null && entryAt !== null) {
          existing.publishedAt = entryAt;
          existing.publishedText = entry.publishedText || existing.publishedText;
        }
        continue;
      }

      const record = {
        courseCode,
        courseDisplay,
        courseName,
        termCode,
        unid,
        title: entry.title,
        bodyText: "",
        previewText: "",
        publishedAt: entryAt,
        publishedText: entry.publishedText || "",
        author: "",
        attachments: [],
        url: entry.url ? resolveSafeUrl(entry.url, origin) : courseUrl,
        courseUrl
      };
      items.push(record);
      if (unid) byUnid.set(unid, record);
      if (!byTitle.has(tKey)) byTitle.set(tKey, []);
      byTitle.get(tKey).push(record);
    }

    for (const record of items) {
      const id = `news:${termCode}:${courseCode}:${record.unid || `${normalizeKey(record.title)}|${record.publishedText}`}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      const tags = detectNewsHighlights(record.title, record.bodyText);
      merged.push({
        id,
        ...record,
        tags,
        isExam: tags.some(t => t.type === "exam")
      });
    }
  }

  merged.sort((a, b) => {
    const ta = Number.isFinite(a.publishedAt) ? a.publishedAt : -Infinity;
    const tb = Number.isFinite(b.publishedAt) ? b.publishedAt : -Infinity;
    if (ta !== tb) return tb - ta;
    const pt = String(b.publishedText || "").localeCompare(String(a.publishedText || ""));
    if (pt !== 0) return pt;
    return String(a.title || "").localeCompare(String(b.title || ""));
  });

  return merged.slice(0, 200);
}

export function pruneReadNewsIds(readNewsIds, now = Date.now()) {
  if (!readNewsIds || typeof readNewsIds !== "object") return {};
  const kept = {};
  for (const [key, at] of Object.entries(readNewsIds)) {
    if (Number.isFinite(at) && now - at < 180 * 86400_000) kept[key] = at;
  }
  return kept;
}

export function buildCourseNewsViewList(store) {
  const safeStore = store || emptyAssignmentsStore();
  const readMap = safeStore.readNewsIds && typeof safeStore.readNewsIds === "object" ? safeStore.readNewsIds : {};
  const rawList = Array.isArray(safeStore.courseNews) ? safeStore.courseNews : [];
  let unreadCount = 0;
  let examCount = 0;
  const items = rawList.map(item => {
    const read = Boolean(readMap[item.id]);
    if (!read) unreadCount++;
    const tags = Array.isArray(item.tags) ? item.tags : detectNewsHighlights(item.title, item.bodyText);
    const isExam = Boolean(item.isExam || tags.some(t => t.type === "exam"));
    if (isExam) examCount++;
    return {
      ...item,
      tags,
      isExam,
      attachments: Array.isArray(item.attachments) ? item.attachments : [],
      read
    };
  });
  return {
    items,
    summary: { totalCount: items.length, unreadCount, examCount }
  };
}

export const COURSE_PALETTE_HUES = [205, 262, 34, 344, 164, 188, 232, 92, 312, 18];

export function normalizeCourseColorKey(courseCode) {
  const normalized = String(courseCode || "").toUpperCase().replace(/\s+/g, "").trim();
  if (!normalized || normalized === "自定义" || normalized === "自訂" || normalized === "CUSTOM") return "";
  return normalized;
}

export function buildCourseColorMap(store) {
  const safeStore = store || emptyAssignmentsStore();
  const keys = new Set();
  const add = value => {
    const key = normalizeCourseColorKey(value);
    if (key) keys.add(key);
  };
  for (const c of Array.isArray(safeStore.courses) ? safeStore.courses : []) {
    add(c?.courseCode || c?.displayCode);
  }
  for (const item of Array.isArray(safeStore.oleItems) ? safeStore.oleItems : []) {
    add(item?.courseCode || item?.courseDisplay);
  }
  for (const item of Array.isArray(safeStore.manualItems) ? safeStore.manualItems : []) {
    add(item?.courseCode || item?.courseDisplay);
  }
  for (const item of Array.isArray(safeStore.courseNews) ? safeStore.courseNews : []) {
    add(item?.courseCode || item?.courseDisplay);
  }
  const sorted = [...keys].sort((a, b) => a.localeCompare(b));
  const colorMap = {};
  for (let i = 0; i < sorted.length; i++) {
    colorMap[sorted[i]] = i < COURSE_PALETTE_HUES.length
      ? COURSE_PALETTE_HUES[i]
      : Math.round((205 + i * 137.508) % 360);
  }
  return colorMap;
}

export function getCourseHue(colorMap, courseCode) {
  if (!colorMap || typeof colorMap !== "object") return null;
  const key = normalizeCourseColorKey(courseCode);
  if (!key || !Object.prototype.hasOwnProperty.call(colorMap, key)) return null;
  const hue = colorMap[key];
  return Number.isFinite(hue) ? ((hue % 360) + 360) % 360 : null;
}
