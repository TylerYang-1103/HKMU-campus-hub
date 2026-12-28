import {
  ASSIGNMENTS_KEY,
  ASSIGNMENT_SETTINGS_KEY,
  OLE_ORIGIN,
  emptyAssignmentsStore,
  emptyAssignmentSettings,
  findDueNotifications,
  getUserIdType,
  mergeCourseNews,
  mergeOleAssignments,
  parseCourseFtMainHtml,
  parseCourseFtMainNewsHtml,
  parseCourseNewsJson,
  parseCoursesJson,
  parseTmaStudentJson,
  pruneNotifiedKeys,
  pruneReadNewsIds,
  validateAssignmentSettings,
  validateManualAssignment
} from "./assignments.js";
import {
  CLASS_NOTIFIED_KEY,
  SCHEDULE_KEY,
  emptyScheduleConfig,
  findDueClassReminders,
  nextClassOccurrence,
  pruneClassNotified,
  validateScheduleConfig
} from "./schedule.js";
import { PS_SCHEDULE_LIST_URL, parsePeopleSoftScheduleHtml } from "./ps-schedule.js";
import {
  buildAttendanceApiUrls,
  extractCourseAttendanceMeta,
  mergeAttendanceRecords,
  normalizeAttendanceArchive,
  normalizeAttendanceTargets,
  parseStuAttendListJson,
  sanitizeAttendanceSnapshot,
  validateAttendanceTargetInput
} from "./attendance-progress.js";

const OLE_SESSION_KEY = "campusHubOleSession";
const ASSIGNMENTS_SYNC_ALARM = "campus-hub-assignments-sync";
const ASSIGNMENT_NOTIFY_ALARM = "campus-hub-assignment-notify";
const CLASS_REMINDER_ALARM = "campus-hub-class-reminder";
const ASSIGNMENT_NOTIFY_PERIOD_MINUTES = 15;
const CLASS_REMINDER_PERIOD_MINUTES = 1;
const FETCH_TIMEOUT_MS = 12_000;
const COURSE_FETCH_TIMEOUT_MS = 9_000;
const COURSE_FETCH_CONCURRENCY = 2;
const DDL_NOTIFY_PREFIX = "campus-hub-ddl:";
const CLASS_NOTIFY_PREFIX = "campus-hub-class:";
const TEST_NOTIFY_ID = "campus-hub-test-notify";

let workQueue = Promise.resolve();
function serial(fn) {
  const result = workQueue.then(fn);
  workQueue = result.catch(() => {});
  return result;
}
function fire(fn) {
  void serial(fn).catch(console.error);
}

async function readSchedule() {
  const raw = (await chrome.storage.local.get(SCHEDULE_KEY))[SCHEDULE_KEY];
  const base = emptyScheduleConfig();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}) },
    courses: Array.isArray(raw.courses) ? raw.courses : []
  };
}
async function saveSchedule(config) {
  await chrome.storage.local.set({ [SCHEDULE_KEY]: config });
}
async function readClassNotified() {
  const raw = (await chrome.storage.local.get(CLASS_NOTIFIED_KEY))[CLASS_NOTIFIED_KEY];
  return raw && typeof raw === "object" ? raw : {};
}
async function saveClassNotified(map) {
  await chrome.storage.local.set({ [CLASS_NOTIFIED_KEY]: map });
}
async function readAssignmentsStore() {
  const raw = (await chrome.storage.local.get(ASSIGNMENTS_KEY))[ASSIGNMENTS_KEY];
  const base = emptyAssignmentsStore();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    courses: Array.isArray(raw.courses) ? raw.courses : [],
    oleItems: Array.isArray(raw.oleItems) ? raw.oleItems : [],
    manualItems: Array.isArray(raw.manualItems) ? raw.manualItems : [],
    courseNews: Array.isArray(raw.courseNews) ? raw.courseNews : [],
    readNewsIds: raw.readNewsIds && typeof raw.readNewsIds === "object" ? raw.readNewsIds : {},
    attendanceByCourse: raw.attendanceByCourse && typeof raw.attendanceByCourse === "object" ? raw.attendanceByCourse : {},
    attendanceArchive: normalizeAttendanceArchive(raw.attendanceArchive),
    attendanceTargets: normalizeAttendanceTargets(raw.attendanceTargets),
    overrides: raw.overrides && typeof raw.overrides === "object" ? raw.overrides : {},
    notifiedKeys: raw.notifiedKeys && typeof raw.notifiedKeys === "object" ? raw.notifiedKeys : {},
    syncStats: raw.syncStats && typeof raw.syncStats === "object" ? { ...base.syncStats, ...raw.syncStats } : base.syncStats
  };
}
async function saveAssignmentsStore(store) {
  await chrome.storage.local.set({ [ASSIGNMENTS_KEY]: store });
}
async function readAssignmentSettings() {
  const raw = (await chrome.storage.local.get(ASSIGNMENT_SETTINGS_KEY))[ASSIGNMENT_SETTINGS_KEY];
  return { ...emptyAssignmentSettings(), ...(raw && typeof raw === "object" ? raw : {}) };
}
async function saveAssignmentSettings(settings) {
  await chrome.storage.local.set({ [ASSIGNMENT_SETTINGS_KEY]: settings });
}
async function readOleSession() {
  const raw = (await chrome.storage.session.get(OLE_SESSION_KEY))[OLE_SESSION_KEY];
  return raw && typeof raw === "object" ? raw : { status: "unknown", checkedAt: 0, detail: "" };
}
async function saveOleSession(value) {
  await chrome.storage.session.set({ [OLE_SESSION_KEY]: value });
}

async function scheduleAssignmentsSync(settings) {
  if (!settings.autoSyncEnabled) {
    await chrome.alarms.clear(ASSIGNMENTS_SYNC_ALARM);
    return;
  }
  const periodInMinutes = settings.autoSyncIntervalHours * 60;
  const existing = await chrome.alarms.get(ASSIGNMENTS_SYNC_ALARM);
  if (existing?.periodInMinutes !== periodInMinutes) {
    await chrome.alarms.create(ASSIGNMENTS_SYNC_ALARM, { periodInMinutes });
  }
}
async function scheduleAssignmentNotifications(settings) {
  if (!settings.notifyEnabled) {
    await chrome.alarms.clear(ASSIGNMENT_NOTIFY_ALARM);
    return;
  }
  const existing = await chrome.alarms.get(ASSIGNMENT_NOTIFY_ALARM);
  if (existing?.periodInMinutes !== ASSIGNMENT_NOTIFY_PERIOD_MINUTES) {
    await chrome.alarms.create(ASSIGNMENT_NOTIFY_ALARM, { periodInMinutes: ASSIGNMENT_NOTIFY_PERIOD_MINUTES });
  }
}
async function scheduleClassReminders(schedule) {
  if (!schedule?.settings?.classReminderEnabled) {
    await chrome.alarms.clear(CLASS_REMINDER_ALARM);
    return;
  }
  const existing = await chrome.alarms.get(CLASS_REMINDER_ALARM);
  if (existing?.periodInMinutes !== CLASS_REMINDER_PERIOD_MINUTES) {
    await chrome.alarms.create(CLASS_REMINDER_ALARM, { periodInMinutes: CLASS_REMINDER_PERIOD_MINUTES });
  }
}

function isAuthRedirect(url) {
  try {
    const parsed = new URL(url);
    return parsed.origin !== OLE_ORIGIN || /names\.nsf/i.test(parsed.pathname) || /^\/login/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

async function fetchTextWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { credentials: "include", redirect: "follow", signal: controller.signal });
    if (res.url && isAuthRedirect(res.url)) return { authRequired: true, status: res.status, text: "" };
    if (!res.ok) return { authRequired: res.status === 401 || res.status === 403, status: res.status, text: "", error: `HTTP ${res.status}` };
    const text = await res.text();
    if (/form[^>]+action=["'][^"']*\/login/i.test(text) || /names\.nsf\?Login/i.test(text)) {
      return { authRequired: true, status: res.status, text };
    }
    return { authRequired: false, status: res.status, text };
  } catch (error) {
    const message = error?.name === "AbortError" ? "请求超时" : (error?.message || "网络请求失败");
    return { authRequired: false, status: 0, text: "", error: message };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJsonWithTimeout(url, timeoutMs) {
  const result = await fetchTextWithTimeout(url, timeoutMs);
  if (result.authRequired) return { authRequired: true, error: "需要登录 OLE" };
  if (result.error) return { authRequired: false, error: result.error };
  try {
    return { authRequired: false, data: JSON.parse(result.text) };
  } catch {
    return { authRequired: true, error: "OLE 返回了非 JSON 内容（可能会话已过期）" };
  }
}

async function checkOleSession() {
  const userRes = await fetchJsonWithTimeout(`${OLE_ORIGIN}/ismart/myole.nsf/UserInfo?OpenPage&ran=${Math.random()}`, 10_000);
  const now = Date.now();
  let session;
  if (userRes.authRequired || (userRes.data && (!userRes.data.user_id || userRes.data.user_id === "Anonymous"))) {
    session = { status: "login_required", checkedAt: now, detail: "请先在浏览器中登录 HKMU OLE。" };
  } else if (userRes.error) {
    session = { status: "error", checkedAt: now, detail: userRes.error };
  } else {
    session = { status: "authenticated", checkedAt: now, detail: "当前 OLE 会话可用。" };
  }
  await saveOleSession(session);
  return session;
}

async function fetchCourseFtDetails(courses, timeZone) {
  const targets = courses.filter(c => Boolean(c.ftMainUrl));
  const courseFtMap = {};
  const ftNewsMap = {};
  const attendanceMetaMap = {};
  let enrichedCourses = 0;
  let failedCourses = 0;
  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const course = targets[index++];
      const res = await fetchTextWithTimeout(course.ftMainUrl, COURSE_FETCH_TIMEOUT_MS);
      if (res.authRequired || res.error || !res.text) {
        failedCourses++;
        continue;
      }
      const key = `${course.termCode}_${course.courseCode}`;
      courseFtMap[key] = parseCourseFtMainHtml(res.text, course, OLE_ORIGIN, timeZone);
      ftNewsMap[key] = parseCourseFtMainNewsHtml(res.text, course, OLE_ORIGIN, timeZone);
      attendanceMetaMap[key] = extractCourseAttendanceMeta(res.text, course, OLE_ORIGIN);
      enrichedCourses++;
    }
  }
  const workers = Array.from({ length: Math.min(COURSE_FETCH_CONCURRENCY, targets.length) }, () => worker());
  await Promise.all(workers);
  return { courseFtMap, ftNewsMap, attendanceMetaMap, enrichedCourses, failedCourses };
}

async function fetchCourseAttendanceDetails(courses, attendanceMetaMap, userId, previousMap = {}) {
  const targets = courses.filter(c => !c.isElipace && c.courseCode);
  const nextMap = previousMap && typeof previousMap === "object" ? { ...previousMap } : {};
  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const course = targets[index++];
      const key = course.termCode ? `${course.termCode}_${course.courseCode}` : course.courseCode;
      let meta = attendanceMetaMap[key] || null;
      if (!meta?.dbid && course.url) {
        const fallbackUrl = `${course.url.replace(/\/+$/, "")}/stu_attendance?openpage&student=y&`;
        const fallbackRes = await fetchTextWithTimeout(fallbackUrl, COURSE_FETCH_TIMEOUT_MS);
        if (!fallbackRes.authRequired && !fallbackRes.error && fallbackRes.text) {
          meta = extractCourseAttendanceMeta(fallbackRes.text, course, OLE_ORIGIN);
        }
      }
      const { oleUrl, iattendUrl } = buildAttendanceApiUrls(meta, userId, OLE_ORIGIN);
      if (!oleUrl && !iattendUrl) continue;

      let oleOk = false;
      let oleRecords = [];
      if (oleUrl) {
        const oleRes = await fetchJsonWithTimeout(oleUrl, COURSE_FETCH_TIMEOUT_MS);
        if (!oleRes.authRequired && !oleRes.error && oleRes.data) {
          oleOk = true;
          oleRecords = parseStuAttendListJson(oleRes.data, { courseCode: course.courseCode, isIattend: false });
        }
      }

      let iaOk = false;
      let iaRecords = [];
      if (iattendUrl) {
        try {
          const iaRes = await fetchJsonWithTimeout(iattendUrl, 6000);
          if (!iaRes.authRequired && !iaRes.error && iaRes.data) {
            iaOk = true;
            iaRecords = parseStuAttendListJson(iaRes.data, { courseCode: course.courseCode, isIattend: true });
          }
        } catch { /* Optional endpoint; ignore errors. */ }
      }

      if (oleOk || iaOk) {
        const records = mergeAttendanceRecords(oleRecords, iaRecords);
        nextMap[key] = {
          courseCode: course.courseCode,
          termCode: course.termCode || "",
          dbid: meta?.dbid || nextMap[key]?.dbid || "",
          progressUrl: meta?.progressUrl || nextMap[key]?.progressUrl || "",
          records,
          syncedAt: Date.now()
        };
      } else if (meta?.progressUrl && !nextMap[key]) {
        nextMap[key] = {
          courseCode: course.courseCode,
          termCode: course.termCode || "",
          dbid: meta.dbid || "",
          progressUrl: meta.progressUrl,
          records: [],
          syncedAt: 0
        };
      }
    }
  }
  const workers = Array.from({ length: Math.min(COURSE_FETCH_CONCURRENCY, targets.length) }, () => worker());
  await Promise.all(workers);
  return nextMap;
}

async function fetchCourseNewsDetails(courses, timeZone) {
  const targets = courses.filter(c => Boolean(c.newsApiUrl));
  const jsonNewsMap = {};
  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const course = targets[index++];
      const res = await fetchJsonWithTimeout(course.newsApiUrl, COURSE_FETCH_TIMEOUT_MS);
      if (res.authRequired || res.error || !res.data || res.data.error) {
        continue;
      }
      jsonNewsMap[`${course.termCode}_${course.courseCode}`] = parseCourseNewsJson(res.data, course, OLE_ORIGIN, timeZone);
    }
  }
  const workers = Array.from({ length: Math.min(COURSE_FETCH_CONCURRENCY, targets.length) }, () => worker());
  await Promise.all(workers);
  return jsonNewsMap;
}

async function syncOleAssignments() {
  const schedule = await readSchedule();
  const timeZone = schedule.settings.timeZone || "Asia/Hong_Kong";
  const store = await readAssignmentsStore();
  const settings = await readAssignmentSettings();

  const userRes = await fetchJsonWithTimeout(`${OLE_ORIGIN}/ismart/myole.nsf/UserInfo?OpenPage&ran=${Math.random()}`, FETCH_TIMEOUT_MS);
  const userId = userRes.data?.user_id;
  if (userRes.authRequired || (userRes.data && (!userId || userId === "Anonymous"))) {
    await saveOleSession({ status: "login_required", checkedAt: Date.now(), detail: "OLE 会话未登录或已过期。" });
    const failed = {
      ...store,
      lastSyncStatus: "auth_required",
      lastSyncMessage: "OLE 会话未登录或已过期，请先打开 OLE 登录后再同步。"
    };
    await saveAssignmentsStore(failed);
    return failed;
  }
  if (userRes.error) {
    await saveOleSession({ status: "error", checkedAt: Date.now(), detail: userRes.error });
    const failed = {
      ...store,
      lastSyncStatus: "error",
      lastSyncMessage: `同步 OLE 作业失败：${userRes.error}`
    };
    await saveAssignmentsStore(failed);
    return failed;
  }

  const userType = getUserIdType(userId);
  const encodedId = encodeURIComponent(userId);
  const stamp = Date.now();
  const [coursesRes, tmaRes] = await Promise.all([
    fetchJsonWithTimeout(`${OLE_ORIGIN}/ismart/myole_${userType}.nsf/json/${encodedId}?OpenDocument&key=JSON_courses&d=${Math.floor(stamp / 1000)}`, FETCH_TIMEOUT_MS),
    fetchJsonWithTimeout(`${OLE_ORIGIN}/ismart/myole_${userType}.nsf/JSON/${encodedId}?openDocument&key=JSON_tma_student&start=0&d=${stamp}`, FETCH_TIMEOUT_MS)
  ]);

  if (coursesRes.authRequired || tmaRes.authRequired) {
    await saveOleSession({ status: "login_required", checkedAt: Date.now(), detail: "OLE 会话已过期。" });
    const failed = {
      ...store,
      lastSyncStatus: "auth_required",
      lastSyncMessage: "OLE 会话未登录或已过期，请先打开 OLE 登录后再同步。"
    };
    await saveAssignmentsStore(failed);
    return failed;
  }
  if (coursesRes.error || tmaRes.error) {
    const errText = coursesRes.error || tmaRes.error || "读取 OLE 作业失败";
    const failed = {
      ...store,
      lastSyncStatus: "error",
      lastSyncMessage: `同步 OLE 作业失败：${errText}`
    };
    await saveAssignmentsStore(failed);
    return failed;
  }

  const courses = parseCoursesJson(coursesRes.data, OLE_ORIGIN);
  const tmaItems = parseTmaStudentJson(tmaRes.data, courses, OLE_ORIGIN, timeZone);
  let courseFtMap = {};
  let ftNewsMap = {};
  let jsonNewsMap = {};
  let attendanceMetaMap = {};
  let enrichedCourses = 0;
  let failedCourses = 0;
  if (courses.length) {
    const [enriched, newsMap] = await Promise.all([
      settings.enrichCourseDetails
        ? fetchCourseFtDetails(courses, timeZone)
        : Promise.resolve({ courseFtMap: {}, ftNewsMap: {}, attendanceMetaMap: {}, enrichedCourses: 0, failedCourses: 0 }),
      fetchCourseNewsDetails(courses, timeZone)
    ]);
    courseFtMap = enriched.courseFtMap;
    ftNewsMap = enriched.ftNewsMap;
    attendanceMetaMap = enriched.attendanceMetaMap || {};
    enrichedCourses = enriched.enrichedCourses;
    failedCourses = enriched.failedCourses;
    jsonNewsMap = newsMap;
  }
  const oleItems = mergeOleAssignments(tmaItems, courseFtMap, courses, OLE_ORIGIN, timeZone);
  const courseNews = mergeCourseNews(jsonNewsMap, ftNewsMap, courses, OLE_ORIGIN);
  const attendanceByCourse = courses.length
    ? await fetchCourseAttendanceDetails(courses, attendanceMetaMap, userId, store.attendanceByCourse)
    : (store.attendanceByCourse || {});
  const attendanceArchive = normalizeAttendanceArchive(store.attendanceArchive);
  for (const key of Object.keys(attendanceArchive.courseFolders)) {
    const fresh = attendanceByCourse[key];
    if (!fresh) continue;
    const matchedCourse = courses.find(c => (c.termCode ? `${c.termCode}_${c.courseCode}` : c.courseCode) === key);
    const prevSnap = attendanceArchive.snapshots[key] || {};
    const updatedSnap = sanitizeAttendanceSnapshot({
      key,
      courseCode: matchedCourse?.courseCode || prevSnap.courseCode || fresh.courseCode,
      courseDisplay: matchedCourse?.displayCode || prevSnap.courseDisplay || fresh.courseCode,
      courseName: matchedCourse?.name || prevSnap.courseName || fresh.courseCode,
      termCode: matchedCourse?.termCode || prevSnap.termCode || fresh.termCode,
      progressUrl: fresh.progressUrl || prevSnap.progressUrl || "",
      courseUrl: matchedCourse?.url || prevSnap.courseUrl || "",
      records: Array.isArray(fresh.records) && fresh.records.length ? fresh.records : (prevSnap.records || []),
      syncedAt: fresh.syncedAt || prevSnap.syncedAt || Date.now(),
      savedAt: Date.now()
    }, key);
    if (updatedSnap) attendanceArchive.snapshots[key] = updatedSnap;
  }
  const totalAttendanceRecords = Object.values(attendanceByCourse)
    .reduce((sum, entry) => sum + (Array.isArray(entry?.records) ? entry.records.length : 0), 0);
  const now = Date.now();
  const detailNote = settings.enrichCourseDetails
    ? `（详情补全 ${enrichedCourses}/${courses.filter(c => c.ftMainUrl).length}${failedCourses ? `，${failedCourses} 门失败` : ""}）`
    : "";

  const updated = {
    ...store,
    courses,
    oleItems,
    courseNews,
    attendanceByCourse,
    attendanceArchive,
    readNewsIds: pruneReadNewsIds(store.readNewsIds, now),
    lastSyncAt: now,
    lastSyncStatus: "ok",
    lastSyncMessage: `已同步 ${courses.length} 门课程、${oleItems.length} 条作业、${courseNews.length} 条公告、${totalAttendanceRecords} 条考勤${detailNote}`,
    syncStats: { courseCount: courses.length, totalOle: oleItems.length, totalNews: courseNews.length, totalAttendanceRecords, enrichedCourses, failedCourses }
  };
  await saveOleSession({ status: "authenticated", checkedAt: Date.now(), detail: "当前 OLE 会话可用。" });
  await saveAssignmentsStore(updated);
  try {
    await checkAndDeliverAssignmentNotifications();
  } catch {
    /* Notification errors must not fail sync. */
  }
  return updated;
}

async function checkAndDeliverAssignmentNotifications() {
  if (!chrome.notifications?.create) return { sent: 0 };
  const store = await readAssignmentsStore();
  const settings = await readAssignmentSettings();
  const now = Date.now();
  const pruned = pruneNotifiedKeys(store.notifiedKeys, now);
  const prunedChanged = Object.keys(pruned).length !== Object.keys(store.notifiedKeys || {}).length;
  store.notifiedKeys = pruned;
  const due = findDueNotifications(store, settings, now);
  if (!due.length) {
    if (prunedChanged) await saveAssignmentsStore(store);
    return { sent: 0 };
  }
  const iconUrl = chrome.runtime.getURL("icons/icon-128.png");
  if (due.length <= 3) {
    for (const entry of due) {
      await chrome.notifications.create(`${DDL_NOTIFY_PREFIX}${entry.key}`, {
        type: "basic",
        iconUrl,
        title: entry.title,
        message: entry.message,
        priority: entry.threshold === "overdue" ? 2 : 1
      });
    }
  } else {
    for (const entry of due.slice(0, 2)) {
      await chrome.notifications.create(`${DDL_NOTIFY_PREFIX}${entry.key}`, {
        type: "basic",
        iconUrl,
        title: entry.title,
        message: entry.message,
        priority: entry.threshold === "overdue" ? 2 : 1
      });
    }
    await chrome.notifications.create(`${DDL_NOTIFY_PREFIX}summary:${now}`, {
      type: "basic",
      iconUrl,
      title: `还有 ${due.length - 2} 项作业即将截止`,
      message: "点击打开校园面板查看完整 DDL 列表。",
      priority: 1
    });
  }
  for (const entry of due) {
    for (const key of entry.markKeys) store.notifiedKeys[key] = now;
  }
  await saveAssignmentsStore(store);
  return { sent: due.length };
}

async function checkAndDeliverClassReminders() {
  if (!chrome.notifications?.create) return { sent: 0 };
  const schedule = await readSchedule();
  const now = Date.now();
  const pruned = pruneClassNotified(await readClassNotified(), now);
  const due = findDueClassReminders(schedule, pruned, now);
  if (!due.length) {
    await saveClassNotified(pruned);
    return { sent: 0 };
  }
  const iconUrl = chrome.runtime.getURL("icons/icon-128.png");
  for (const entry of due) {
    const roomPart = entry.course.room ? ` · ${entry.course.room}` : "";
    await chrome.notifications.create(`${CLASS_NOTIFY_PREFIX}${entry.key}`, {
      type: "basic",
      iconUrl,
      title: `即将上课：${entry.course.name}`,
      message: `约 ${entry.minutesLeft} 分钟后（${entry.course.time}）开始${roomPart}`,
      priority: 1
    });
    pruned[entry.key] = now;
  }
  await saveClassNotified(pruned);
  return { sent: due.length };
}

async function openDashboard(hash = "") {
  const baseUrl = chrome.runtime.getURL("dashboard.html");
  const targetUrl = hash ? `${baseUrl}#${hash}` : baseUrl;
  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (tabs[0]) {
    const update = hash ? { active: true, url: targetUrl } : { active: true };
    await chrome.tabs.update(tabs[0].id, update);
    await chrome.windows.update(tabs[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

function readPeopleSoftFrameDom() {
  const hasScheduleDom = Boolean(
    document.getElementById("SSR_SSENRL_LIST") ||
    document.querySelector('[id^="CLASS_MTG_VW$scroll$"]') ||
    document.querySelector('[id^="win0divDERIVED_REGFRM1_DESCR20$"]') ||
    document.getElementById("WEEKLY_SCHED_HTMLAREA") ||
    document.querySelector('[id^="SSR_DUMMY_RECV1"]')
  );
  if (!hasScheduleDom) return null;
  return {
    ok: true,
    url: location.href,
    html: document.documentElement ? document.documentElement.outerHTML : ""
  };
}

function psTabHintResponse(tabHint) {
  if (tabHint === "term_select") {
    return {
      status: "term_select",
      url: PS_SCHEDULE_LIST_URL,
      message: "MyHKMU 需要先选择学期。请打开课表页选好学期并切换到 List View 后，再回来点「重新读取」。"
    };
  }
  if (tabHint === "weekly") {
    return {
      status: "weekly_view",
      url: PS_SCHEDULE_LIST_URL,
      message: "检测到当前页是 Weekly Calendar View，请在页面顶部切换为 List View 后再点「重新读取」。"
    };
  }
  return null;
}

async function fetchPeopleSoftSchedule() {
  let tabHint = "";
  let emptyTabList = null;
  const inspectHtml = html => {
    const parsed = parsePeopleSoftScheduleHtml(html);
    if (parsed.kind === "list" && parsed.items.length > 0) {
      return { status: "ok", source: "tab", ...parsed };
    }
    if (parsed.kind === "list") {
      emptyTabList = emptyTabList || { status: "ok", source: "tab", ...parsed };
    } else if (!tabHint && ["weekly", "term_select"].includes(parsed.kind)) {
      tabHint = parsed.kind;
    }
    return null;
  };
  try {
    const openTabs = await chrome.tabs.query({
      url: ["https://vis90prd.hkmu.edu.hk/*", "https://vip91prd.hkmu.edu.hk/*"]
    });
    const ordered = [...openTabs].sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)));
    for (const tab of ordered) {
      if (!tab?.id) continue;
      let handledByScripting = false;
      if (typeof chrome.scripting?.executeScript === "function") {
        try {
          const frameResults = await chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            func: readPeopleSoftFrameDom
          });
          handledByScripting = true;
          for (const entry of Array.isArray(frameResults) ? frameResults : []) {
            if (entry?.result?.ok && typeof entry.result.html === "string") {
              const hit = inspectHtml(entry.result.html);
              if (hit) return hit;
            }
          }
        } catch {
          handledByScripting = false;
        }
      }
      if (!handledByScripting) {
        try {
          const resp = await chrome.tabs.sendMessage(tab.id, { type: "READ_PS_SCHEDULE" });
          if (resp?.ok && typeof resp.html === "string") {
            const hit = inspectHtml(resp.html);
            if (hit) return hit;
          }
        } catch { /* Tab may not have reader injected yet. */ }
      }
    }
  } catch { /* Ignore tab query errors and fall back to fetch. */ }

  if (emptyTabList) return emptyTabList;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(PS_SCHEDULE_LIST_URL, {
      credentials: "include",
      redirect: "follow",
      signal: controller.signal
    });
    const finalUrl = res.url || "";
    const redirectedLogin = (() => {
      if (!finalUrl) return false;
      try {
        const u = new URL(finalUrl);
        return u.hostname !== "vis90prd.hkmu.edu.hk" || /cmd=login|cmd=expire|signon/i.test(u.href);
      } catch { return false; }
    })();
    if (res.status === 401 || res.status === 403 || redirectedLogin) {
      const hintReply = psTabHintResponse(tabHint);
      if (hintReply) return hintReply;
      return {
        status: "auth_required",
        url: PS_SCHEDULE_LIST_URL,
        message: "尚未登录 MyHKMU，请先打开课表页完成登录后再点「重新读取」。"
      };
    }
    if (!res.ok) {
      return {
        status: "error",
        url: PS_SCHEDULE_LIST_URL,
        message: `读取 MyHKMU 失败（HTTP ${res.status}），可打开课表页或导入本地 HTML 文件。`
      };
    }
    const text = await res.text();
    const parsed = parsePeopleSoftScheduleHtml(text);
    if (parsed.kind === "list") {
      return { status: "ok", source: "fetch", ...parsed };
    }
    const hintReply = psTabHintResponse(parsed.kind === "login" || parsed.kind === "unknown" ? tabHint : parsed.kind);
    if (hintReply) return hintReply;
    if (parsed.kind === "login") {
      return {
        status: "auth_required",
        url: PS_SCHEDULE_LIST_URL,
        message: "尚未登录 MyHKMU，请先打开课表页完成登录后再点「重新读取」。"
      };
    }
    return {
      status: "error",
      url: PS_SCHEDULE_LIST_URL,
      message: "未能识别 MyHKMU 课表内容，可打开 List View 页面后再点「重新读取」，或导入本地保存的 HTML 文件。"
    };
  } catch (error) {
    const reason = error?.name === "AbortError" ? "请求超时" : (error?.message || "网络异常");
    return {
      status: "error",
      url: PS_SCHEDULE_LIST_URL,
      message: `读取 MyHKMU 失败：${reason}`
    };
  } finally {
    clearTimeout(timer);
  }
}

async function initialize() {
  const schedule = await readSchedule();
  const assignmentSettings = await readAssignmentSettings();
  await scheduleClassReminders(schedule);
  await scheduleAssignmentsSync(assignmentSettings);
  await scheduleAssignmentNotifications(assignmentSettings);
  try { await checkAndDeliverAssignmentNotifications(); } catch { /* Notification errors must not fail startup. */ }
}

chrome.runtime.onInstalled.addListener(() => { fire(initialize); });
chrome.runtime.onStartup.addListener(() => { fire(initialize); });
chrome.action.onClicked.addListener(() => { void openDashboard().catch(console.error); });
chrome.notifications?.onClicked?.addListener(notificationId => {
  if (typeof notificationId !== "string") return;
  if (notificationId.startsWith(CLASS_NOTIFY_PREFIX)) {
    void chrome.notifications.clear(notificationId);
    void openDashboard("schedule").catch(console.error);
    return;
  }
  if (notificationId.startsWith(DDL_NOTIFY_PREFIX) || notificationId === TEST_NOTIFY_ID) {
    void chrome.notifications.clear(notificationId);
    void openDashboard("assignments").catch(console.error);
  }
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ASSIGNMENTS_SYNC_ALARM) fire(syncOleAssignments);
  else if (alarm.name === ASSIGNMENT_NOTIFY_ALARM) fire(checkAndDeliverAssignmentNotifications);
  else if (alarm.name === CLASS_REMINDER_ALARM) fire(checkAndDeliverClassReminders);
});

async function handle(message, sender) {
  if ((sender.url || "").split(/[?#]/, 1)[0] !== chrome.runtime.getURL("dashboard.html")) {
    throw new Error("只有控制面板可以执行此操作。");
  }
  if (message.type === "GET_STATE") {
    const schedule = await readSchedule();
    return {
      schedule,
      nextClass: nextClassOccurrence(schedule),
      oleSession: await readOleSession(),
      assignments: await readAssignmentsStore(),
      assignmentSettings: await readAssignmentSettings(),
      assignmentsAlarm: await chrome.alarms.get(ASSIGNMENTS_SYNC_ALARM),
      assignmentNotifyAlarm: await chrome.alarms.get(ASSIGNMENT_NOTIFY_ALARM)
    };
  }
  if (message.type === "CHECK_OLE_SESSION") {
    return checkOleSession();
  }
  if (message.type === "SAVE_SCHEDULE" || message.type === "IMPORT_SCHEDULE") {
    const current = await readSchedule();
    if (message.revision !== undefined && message.revision !== current.revision) {
      throw new Error("课表已在另一个标签页更新，请刷新后重试。");
    }
    const updated = validateScheduleConfig(message.schedule);
    updated.revision = current.revision + 1;
    await saveSchedule(updated);
    await scheduleClassReminders(updated);
    return { schedule: updated, nextClass: nextClassOccurrence(updated) };
  }
  if (message.type === "SYNC_ASSIGNMENTS") {
    return syncOleAssignments();
  }
  if (message.type === "FETCH_PS_SCHEDULE") {
    return fetchPeopleSoftSchedule();
  }
  if (message.type === "SET_ASSIGNMENT_SETTINGS") {
    const settings = validateAssignmentSettings(message.settings);
    await saveAssignmentSettings(settings);
    await scheduleAssignmentsSync(settings);
    await scheduleAssignmentNotifications(settings);
    return {
      settings,
      alarm: await chrome.alarms.get(ASSIGNMENTS_SYNC_ALARM),
      notifyAlarm: await chrome.alarms.get(ASSIGNMENT_NOTIFY_ALARM)
    };
  }
  if (message.type === "SAVE_MANUAL_ASSIGNMENT") {
    const schedule = await readSchedule();
    const store = await readAssignmentsStore();
    const item = validateManualAssignment(message.item, schedule.settings.timeZone);
    const index = store.manualItems.findIndex(existing => existing.id === item.id);
    if (index === -1) store.manualItems.push(item);
    else {
      item.createdAt = store.manualItems[index].createdAt || item.createdAt;
      store.manualItems[index] = item;
    }
    await saveAssignmentsStore(store);
    try {
      await checkAndDeliverAssignmentNotifications();
    } catch {
      /* Notification errors must not fail save. */
    }
    return readAssignmentsStore();
  }
  if (message.type === "DELETE_MANUAL_ASSIGNMENT") {
    if (typeof message.id !== "string" || !message.id) throw new Error("作业 ID 无效。");
    const store = await readAssignmentsStore();
    store.manualItems = store.manualItems.filter(item => item.id !== message.id);
    delete store.overrides[message.id];
    await saveAssignmentsStore(store);
    return store;
  }
  if (message.type === "UPDATE_ASSIGNMENT_OVERRIDE") {
    if (typeof message.id !== "string" || !message.id) throw new Error("作业 ID 无效。");
    const store = await readAssignmentsStore();
    const current = store.overrides[message.id] && typeof store.overrides[message.id] === "object"
      ? store.overrides[message.id]
      : {};
    const next = { ...current };
    if ("done" in message) next.done = Boolean(message.done);
    if ("hidden" in message) next.hidden = Boolean(message.hidden);
    if ("note" in message) {
      const noteText = typeof message.note === "string" ? message.note.trim() : "";
      if (noteText.length > 300) throw new Error("备注不能超过 300 个字符。");
      next.note = noteText;
    }
    if (!next.done && !next.hidden && !next.note) delete store.overrides[message.id];
    else store.overrides[message.id] = next;
    await saveAssignmentsStore(store);
    return store;
  }
  if (message.type === "MARK_NEWS_READ") {
    const store = await readAssignmentsStore();
    const now = Date.now();
    const nextRead = pruneReadNewsIds(store.readNewsIds, now);
    if (message.all) {
      for (const item of store.courseNews) {
        if (item?.id) nextRead[item.id] = now;
      }
    } else if (Array.isArray(message.ids)) {
      for (const id of message.ids) {
        if (typeof id === "string" && id) nextRead[id] = now;
      }
    } else {
      throw new Error("公告 ID 列表无效。");
    }
    store.readNewsIds = nextRead;
    await saveAssignmentsStore(store);
    return store;
  }
  if (message.type === "MANAGE_ATTENDANCE_ARCHIVE") {
    const store = await readAssignmentsStore();
    const archive = normalizeAttendanceArchive(store.attendanceArchive);
    const act = String(message.action || "");
    const buildSnapshot = (key, rawSnap) => {
      if (rawSnap && typeof rawSnap === "object") return sanitizeAttendanceSnapshot(rawSnap, key);
      const course = (store.courses || []).find(c => (c.termCode ? `${c.termCode}_${c.courseCode}` : c.courseCode) === key);
      const att = store.attendanceByCourse?.[key];
      if (!course && !att) return archive.snapshots[key] || null;
      return sanitizeAttendanceSnapshot({
        key,
        courseCode: course?.courseCode || att?.courseCode || key,
        courseDisplay: course?.displayCode || course?.courseCode || key,
        courseName: course?.name || course?.displayCode || key,
        termCode: course?.termCode || att?.termCode || "",
        progressUrl: att?.progressUrl || "",
        courseUrl: course?.url || "",
        records: Array.isArray(att?.records) ? att.records : [],
        syncedAt: Number(att?.syncedAt) || 0,
        savedAt: Date.now()
      }, key);
    };
    if (act === "create_folder") {
      const name = typeof message.name === "string" ? message.name.trim() : "";
      if (!name || name.length > 40) throw new Error("归档夹名称须为 1–40 个字符。");
      if (archive.folders.length >= 50) throw new Error("最多创建 50 个归档文件夹。");
      if (archive.folders.some(f => f.name.toLowerCase() === name.toLowerCase())) throw new Error(`归档夹“${name}”已存在。`);
      const folder = { id: crypto.randomUUID(), name, createdAt: Date.now() };
      archive.folders.push(folder);
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store, folder };
    }
    if (act === "rename_folder") {
      const folder = archive.folders.find(f => f.id === message.folderId);
      if (!folder) throw new Error("归档夹不存在。");
      const name = typeof message.name === "string" ? message.name.trim() : "";
      if (!name || name.length > 40) throw new Error("归档夹名称须为 1–40 个字符。");
      if (archive.folders.some(f => f.id !== folder.id && f.name.toLowerCase() === name.toLowerCase())) throw new Error(`归档夹“${name}”已存在。`);
      folder.name = name;
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store, folder };
    }
    if (act === "delete_folder") {
      const idx = archive.folders.findIndex(f => f.id === message.folderId);
      if (idx === -1) throw new Error("归档夹不存在。");
      archive.folders.splice(idx, 1);
      for (const [k, fid] of Object.entries(archive.courseFolders)) {
        if (fid === message.folderId) {
          delete archive.courseFolders[k];
          if (!archive.deletedKeys[k]) delete archive.snapshots[k];
        }
      }
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store };
    }
    if (act === "archive_course") {
      const key = typeof message.courseKey === "string" ? message.courseKey.trim() : "";
      const folderId = typeof message.folderId === "string" ? message.folderId.trim() : "";
      if (!key) throw new Error("课程标识无效。");
      if (!archive.folders.some(f => f.id === folderId)) throw new Error("请先选择或新建一个归档文件夹。");
      archive.courseFolders[key] = folderId;
      delete archive.deletedKeys[key];
      const snap = buildSnapshot(key, message.snapshot);
      if (snap) archive.snapshots[key] = snap;
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store };
    }
    if (act === "unarchive_course") {
      const key = typeof message.courseKey === "string" ? message.courseKey.trim() : "";
      if (!key) throw new Error("课程标识无效。");
      delete archive.courseFolders[key];
      if (!archive.deletedKeys[key]) delete archive.snapshots[key];
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store };
    }
    if (act === "delete_course") {
      const key = typeof message.courseKey === "string" ? message.courseKey.trim() : "";
      if (!key) throw new Error("课程标识无效。");
      archive.deletedKeys[key] = Date.now();
      delete archive.courseFolders[key];
      const snap = buildSnapshot(key, message.snapshot);
      if (snap) archive.snapshots[key] = snap;
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store };
    }
    if (act === "restore_course") {
      const key = typeof message.courseKey === "string" ? message.courseKey.trim() : "";
      if (!key) throw new Error("课程标识无效。");
      delete archive.deletedKeys[key];
      if (!archive.courseFolders[key]) delete archive.snapshots[key];
      store.attendanceArchive = archive;
      await saveAssignmentsStore(store);
      return { store };
    }
    throw new Error("未知归档操作。");
  }
  if (message.type === "SAVE_ATTENDANCE_TARGET") {
    const store = await readAssignmentsStore();
    const courseKey = typeof message.courseKey === "string" ? message.courseKey.trim() : "";
    if (!courseKey) throw new Error("课程标识无效。");
    const targets = normalizeAttendanceTargets(store.attendanceTargets);
    if (message.clear === true) {
      delete targets[courseKey];
    } else {
      targets[courseKey] = validateAttendanceTargetInput({
        targetPercent: message.targetPercent,
        totalOverride: message.totalOverride
      });
    }
    store.attendanceTargets = targets;
    await saveAssignmentsStore(store);
    return { store };
  }
  if (message.type === "TEST_NOTIFICATION") {
    if (!chrome.notifications?.create) throw new Error("当前浏览器环境不支持系统通知。");
    await chrome.notifications.create(TEST_NOTIFY_ID, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
      title: "校园面板 · 通知测试成功",
      message: "DDL 与课前系统提醒已就绪，点击通知可快速返回面板。",
      priority: 2
    });
    return { ok: true, id: TEST_NOTIFY_ID };
  }
  throw new Error("未知操作。");
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return false;
  serial(() => handle(message, sender))
    .then(data => sendResponse({ ok: true, data }))
    .catch(error => sendResponse({ ok: false, error: error.message }));
  return true;
});
