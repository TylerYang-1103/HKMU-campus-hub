import { buildAssignmentViewList, buildCourseColorMap, buildCourseNewsViewList, emptyAssignmentSettings, emptyAssignmentsStore, getCourseHue, normalizeCourseColorKey } from "./assignments.js";
import { extractCourseCodeKey, layoutDayEvents, parsePeopleSoftScheduleHtml, parseTimeToMinutes } from "./ps-schedule.js";
import { buildAttendanceProgressView, computeAttendancePlan } from "./attendance-progress.js";
import { emptyScheduleConfig, nextClassOccurrence, validateScheduleConfig } from "./schedule.js";
import { WEEKDAYS, httpUrl, zonedParts } from "./time.js";

const $ = selector => document.querySelector(selector);
const THEME_KEY = "campusHubTheme";
const DRAWERS = {
  settings: "#settings-drawer",
  archive: "#archive-drawer"
};

let data = {
  schedule: emptyScheduleConfig(),
  nextClass: null,
  oleSession: { status: "unknown", checkedAt: 0, detail: "" },
  assignments: emptyAssignmentsStore(),
  assignmentSettings: emptyAssignmentSettings(),
  assignmentsAlarm: null,
  assignmentNotifyAlarm: null
};
let dayFilter = "all";
let scheduleViewMode = "grid";
let showWeekendColumns = false;
let assStatusFilter = "pending";
let assCourseFilter = "all";
let assSearchQuery = "";
let activeWorkspaceTab = "assignments";
let newsTypeFilter = "all";
let newsCourseFilter = "all";
let newsSearchQuery = "";
let attStatusFilter = "all";
let attSearchQuery = "";
let archiveDrawerTab = "all";
let archivePickTarget = null;
let archivePickSelectedFolderId = "";
let targetDialogItem = null;
let activeDrawer = null;
const expandedNewsIds = new Set();
const expandedAttendanceKeys = new Set();
const expandedArchiveKeys = new Set();
const unreadSessionKeepIds = new Set();
let editCourseId = null;
let editAssignmentId = null;
let editAssignmentCreatedAt = 0;
let settingsDirty = false;
let syncingAssignments = false;
let checkingOle = false;
let psParsedItems = [];
let psTermTitle = "";
let psFetching = false;
let psAwaitingReturnFetch = false;
let toastTimer;
let refreshTimer;

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function toast(message, error = false) {
  clearTimeout(toastTimer);
  const el = $("#toast");
  el.textContent = message;
  el.className = error ? "glass-toast error" : "glass-toast";
  el.hidden = false;
  toastTimer = setTimeout(() => { el.hidden = true; }, error ? 6500 : 3800);
}
function guarded(fn) {
  return async event => {
    const button = event?.submitter || (event?.currentTarget?.tagName === "BUTTON" ? event.currentTarget : null);
    if (button) button.disabled = true;
    try { await fn(event); }
    catch (error) { toast(error.message || String(error), true); }
    finally { if (button) button.disabled = false; }
  };
}
async function send(type, values = {}) {
  if (!globalThis.chrome?.runtime?.id) throw new Error("请通过扩展图标打开此面板。");
  const reply = await chrome.runtime.sendMessage({ type, ...values });
  if (!reply?.ok) throw new Error(reply?.error || "扩展后台无响应，请重新加载扩展。");
  return reply.data;
}
async function refresh() {
  data = await send("GET_STATE");
  render();
}
async function command(type, values = {}) {
  await send(type, values);
  await refresh();
}
async function saveSchedule(schedule, type = "SAVE_SCHEDULE") {
  const checked = validateScheduleConfig(schedule);
  await send(type, { schedule: checked, revision: data.schedule.revision });
  await refresh();
}
function action(label, handler, className = "text-btn") {
  const button = node("button", label, className);
  button.type = "button";
  button.addEventListener("click", guarded(handler));
  return button;
}
function safeHref(url) {
  return url ? (httpUrl(url) || "") : "";
}
function dateTime(ms) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: data.schedule.settings.timeZone,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(ms);
}
function durationText(ms) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  if (minutes < 60) return `${minutes} 分钟后`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} 小时 ${rest} 分钟后` : `${hours} 小时后`;
}

// Theme controller
function getThemePref() {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return raw === "light" || raw === "dark" || raw === "system" ? raw : "dark";
  } catch {
    return "dark";
  }
}
function applyTheme(pref) {
  const resolved = pref === "system"
    ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
    : pref;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePref = pref;
  const labels = { dark: "☾ 夜间", light: "☀ 浅色", system: "◐ 自动" };
  $("#theme-cycle-label").textContent = labels[pref] || labels.dark;
}
function cycleTheme() {
  const order = ["dark", "light", "system"];
  const next = order[(order.indexOf(getThemePref()) + 1) % order.length];
  try { localStorage.setItem(THEME_KEY, next); } catch { /* Ignore storage errors. */ }
  applyTheme(next);
}

// Drawers
function openDrawer(name) {
  Object.entries(DRAWERS).forEach(([key, sel]) => { $(sel).hidden = key !== name; });
  activeDrawer = name;
  $("#drawer-backdrop").hidden = false;
  document.body.style.overflow = "hidden";
}
function closeDrawers() {
  Object.values(DRAWERS).forEach(sel => { $(sel).hidden = true; });
  activeDrawer = null;
  $("#drawer-backdrop").hidden = true;
  document.body.style.overflow = "";
}
function setWorkspaceTab(tab) {
  activeWorkspaceTab = tab === "news" || tab === "attendance" ? tab : "assignments";
  unreadSessionKeepIds.clear();
  const isAss = activeWorkspaceTab === "assignments";
  const isNews = activeWorkspaceTab === "news";
  const isAtt = activeWorkspaceTab === "attendance";
  $("#tab-btn-assignments").classList.toggle("active", isAss);
  $("#tab-btn-assignments").setAttribute("aria-selected", String(isAss));
  $("#tab-btn-news").classList.toggle("active", isNews);
  $("#tab-btn-news").setAttribute("aria-selected", String(isNews));
  $("#tab-btn-attendance").classList.toggle("active", isAtt);
  $("#tab-btn-attendance").setAttribute("aria-selected", String(isAtt));
  $("#assignments-tab-pane").hidden = !isAss;
  $("#news-tab-pane").hidden = !isNews;
  $("#attendance-tab-pane").hidden = !isAtt;
  $("#ass-add-btn").hidden = !isAss;
  $("#news-mark-all-read-btn").hidden = !isNews;
  $("#att-open-archive-btn").hidden = !isAtt;
  $("#workspace-panel-sub").textContent = isNews
    ? "HKMU OLE 各门课程公告聚合，自动标亮考试与变动。"
    : isAtt
      ? "对比 OLE 出勤记录与课表节数，规划出勤率目标与可缺勤余量。"
      : "HKMU OLE 作业自动同步与自定义截止时间。";
  renderCourseNews();
  renderAttendanceProgress();
}
function handleHashNavigation() {
  const target = location.hash.slice(1);
  if (target === "settings") {
    openDrawer("settings");
    return;
  }
  if (target === "archive") {
    openDrawer("archive");
    return;
  }
  closeDrawers();
  if (target === "assignments" || target === "news" || target === "attendance") {
    setWorkspaceTab(target);
  }
  const panelId = target === "schedule"
    ? "#schedule-panel"
    : (target === "assignments" || target === "news" || target === "attendance")
      ? "#assignments-panel"
      : "";
  if (panelId) {
    const panel = $(panelId);
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    panel.classList.add("highlight-flash");
    setTimeout(() => panel.classList.remove("highlight-flash"), 1400);
  }
}

function renderClock() {
  const zone = data.schedule.settings.timeZone;
  $("#clock").textContent = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).format(new Date());
  $("#date-label").textContent = new Intl.DateTimeFormat("zh-CN", {
    timeZone: zone,
    month: "long",
    day: "numeric",
    weekday: "long"
  }).format(new Date());
  $("#zone-label").textContent = zone;

  const next = nextClassOccurrence(data.schedule);
  if (next) {
    $("#next-name").textContent = next.course.name;
    const nextTimeRange = next.course.endTime ? `${dateTime(next.at)}–${next.course.endTime}` : dateTime(next.at);
    const roomText = next.course.room ? ` · ${next.course.room}` : "";
    $("#next-detail").textContent = `${nextTimeRange}${roomText}`;
    $("#next-countdown").textContent = `约 ${durationText(next.at - Date.now())}`;
    const safeUrl = safeHref(next.course.url);
    $("#next-open-link").hidden = !safeUrl;
    if (safeUrl) $("#next-open-link").href = safeUrl;
  } else {
    $("#next-name").textContent = data.schedule.courses.length ? "暂无近期课程" : "还没有待上的课程";
    $("#next-detail").textContent = "在下方「每周课表」添加你的课程时间和教室。";
    $("#next-countdown").textContent = "等待设置";
    $("#next-open-link").hidden = true;
  }
}

function renderOleSession() {
  const session = data.oleSession || { status: "unknown", checkedAt: 0, detail: "" };
  const panel = $("#ole-status-panel");
  const status = checkingOle ? "checking" : (session.status || "unknown");
  panel.dataset.status = status;
  const views = {
    checking: ["正在检查 OLE 会话", "静默检测 iole.hkmu.edu.hk 登录状态。"],
    authenticated: ["OLE 已登录", "当前浏览器会话可直接同步作业与 DDL。"],
    login_required: ["需要登录 OLE", "请先打开 OLE 登录，再回来点「同步 OLE」。"],
    error: ["暂时无法连接 OLE", session.detail || "请检查网络后重试。"],
    unknown: ["尚未检查 OLE 会话", "使用静默连接检测 iole.hkmu.edu.hk 登录状态。"]
  };
  const [title, detail] = views[status] || views.unknown;
  $("#ole-status-title").textContent = title;
  $("#ole-status-detail").textContent = detail;
  $("#ole-status-time").textContent = session.checkedAt ? `检查于 ${dateTime(session.checkedAt)}` : "";
  $("#ole-login-link").classList.toggle("accent", status === "login_required");
  $("#ole-recheck").disabled = checkingOle;
}

function setScheduleViewMode(mode) {
  scheduleViewMode = mode === "list" ? "list" : "grid";
  const isGrid = scheduleViewMode === "grid";
  $("#sched-view-grid").classList.toggle("active", isGrid);
  $("#sched-view-grid").setAttribute("aria-selected", String(isGrid));
  $("#sched-view-list").classList.toggle("active", !isGrid);
  $("#sched-view-list").setAttribute("aria-selected", String(!isGrid));
  $("#sched-weekend-wrap").hidden = !isGrid;
  $("#schedule-grid-pane").hidden = !isGrid || data.schedule.courses.length === 0;
  $("#schedule-list-pane").hidden = isGrid;
  renderCourses();
}

function renderTimetableGrid(allCourses) {
  const grid = $("#timetable-grid");
  const pane = $("#schedule-grid-pane");
  grid.replaceChildren();
  if (scheduleViewMode !== "grid" || !allCourses.length) {
    pane.hidden = true;
    return;
  }
  pane.hidden = false;

  const hasWeekendItems = allCourses.some(c => c.days.includes(6) || c.days.includes(0));
  const includeWeekend = showWeekendColumns || hasWeekendItems;
  $("#sched-show-weekend").checked = includeWeekend;
  const visibleDays = includeWeekend ? [1, 2, 3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
  grid.style.setProperty("--tt-days", String(visibleDays.length));

  const colorMap = buildCourseColorMap({
    ...(data.assignments || emptyAssignmentsStore()),
    courses: [
      ...(data.assignments?.courses || []),
      ...allCourses.map(c => ({ courseCode: extractCourseCodeKey(c.name), displayCode: c.name }))
    ]
  });

  const expanded = [];
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (const course of allCourses) {
    const startMin = parseTimeToMinutes(course.time);
    if (startMin === null) continue;
    const parsedEnd = parseTimeToMinutes(course.endTime || "");
    const endMin = parsedEnd !== null && parsedEnd > startMin ? parsedEnd : Math.min(24 * 60, startMin + 60);
    if (startMin < minStart) minStart = startMin;
    if (endMin > maxEnd) maxEnd = endMin;
    for (const day of course.days) {
      if (visibleDays.includes(day)) expanded.push({ day, course, startMin, endMin, id: `${course.id}-${day}` });
    }
  }

  const startHour = Number.isFinite(minStart) ? Math.min(8, Math.floor(minStart / 60)) : 8;
  const endHour = Number.isFinite(maxEnd) ? Math.max(19, Math.ceil(maxEnd / 60)) : 19;
  const totalHours = Math.max(1, endHour - startHour);
  const HOUR_PX = 82;
  const totalHeight = totalHours * HOUR_PX;

  const todayDay = new Date(`${zonedParts(Date.now(), data.schedule.settings.timeZone).date}T12:00:00Z`).getUTCDay();

  const headRow = node("div", undefined, "tt-head-row");
  headRow.append(node("div", "时间", "tt-corner"));
  for (const d of visibleDays) {
    headRow.append(node("div", WEEKDAYS[d], d === todayDay ? "tt-day-head is-today" : "tt-day-head"));
  }

  const bodyRow = node("div", undefined, "tt-body-row");
  const timeCol = node("div", undefined, "tt-time-col");
  timeCol.style.height = `${totalHeight}px`;
  for (let h = startHour; h <= endHour; h++) {
    const labelClass = h === startHour ? "tt-time-label is-first" : h === endHour ? "tt-time-label is-last" : "tt-time-label";
    const lbl = node("span", `${String(h).padStart(2, "0")}:00`, labelClass);
    lbl.style.top = `${(h - startHour) * HOUR_PX}px`;
    timeCol.append(lbl);
  }
  bodyRow.append(timeCol);

  for (const day of visibleDays) {
    const dayCol = node("div", undefined, day === todayDay ? "tt-day-col is-today" : "tt-day-col");
    dayCol.style.height = `${totalHeight}px`;
    for (let h = startHour + 1; h < endHour; h++) {
      const line = node("div", undefined, "tt-hour-line");
      line.style.top = `${(h - startHour) * HOUR_PX}px`;
      dayCol.append(line);
    }

    const dayEvents = layoutDayEvents(expanded.filter(ev => ev.day === day));
    for (const ev of dayEvents) {
      const { course, startMin, endMin, colIndex, colCount } = ev;
      const hue = getCourseHue(colorMap, extractCourseCodeKey(course.name));
      const block = node("button", undefined, course.enabled ? "tt-event" : "tt-event is-disabled");
      block.type = "button";
      if (hue !== null) block.style.setProperty("--course-hue", String(hue));
      const leftPct = (colIndex / colCount) * 100;
      const widthPct = (1 / colCount) * 100;
      block.style.left = `calc(${leftPct}% + 3px)`;
      block.style.width = `calc(${widthPct}% - 6px)`;
      block.style.top = `${((startMin - startHour * 60) / 60) * HOUR_PX + 1}px`;
      block.style.height = `${Math.max(62, ((endMin - startMin) / 60) * HOUR_PX - 3)}px`;

      const [titleMain, titleComp] = String(course.name || "").split(/\s*·\s*/);
      const head = node("div", undefined, "tt-event-head");
      head.append(node("span", titleMain || course.name, "tt-event-title"));
      const safeUrl = safeHref(course.url);
      if (safeUrl) {
        const ext = node("a", "↗", "tt-event-link");
        ext.href = safeUrl;
        ext.target = "_blank";
        ext.rel = "noreferrer";
        ext.title = "打开课程页面";
        ext.addEventListener("click", e => e.stopPropagation());
        head.append(ext);
      } else if (!course.enabled) {
        head.append(node("span", "停用", "tt-event-pill"));
      }
      block.append(head);

      const timeLabel = course.endTime ? `${course.time} – ${course.endTime}` : course.time;
      block.append(node("span", timeLabel, "tt-event-time"));
      const subText = [titleComp, course.room].filter(Boolean).join(" · ");
      if (subText) block.append(node("span", subText, "tt-event-sub"));
      block.title = `${course.name}\n${timeLabel}${course.room ? `\n${course.room}` : ""}（点击编辑）`;
      block.addEventListener("click", () => openCourseDialog(course));
      dayCol.append(block);
    }

    bodyRow.append(dayCol);
  }

  grid.append(headRow, bodyRow);
}

function renderCourses() {
  const filters = $("#day-filters");
  filters.replaceChildren();
  for (const day of ["all", 1, 2, 3, 4, 5, 6, 0]) {
    filters.append(
      action(day === "all" ? "全部" : WEEKDAYS[day], () => { dayFilter = day; renderCourses(); }, `filter${dayFilter === day ? " active" : ""}`)
    );
  }
  const courses = data.schedule.courses
    .filter(c => dayFilter === "all" || c.days.includes(dayFilter))
    .sort((a, b) => a.time.localeCompare(b.time));
  $("#course-count").textContent = data.schedule.courses.length;
  $("#clear-courses-btn").hidden = data.schedule.courses.length === 0;
  const list = $("#course-list");
  list.replaceChildren();
  renderTimetableGrid(data.schedule.courses);
  $("#courses-empty").hidden = scheduleViewMode === "grid" ? data.schedule.courses.length > 0 : courses.length > 0;

  for (const course of courses) {
    const card = node("article", undefined, `course-card${course.enabled ? "" : " disabled"}`);
    const top = node("div", undefined, "course-card-top");
    const info = node("div");
    info.append(node("span", course.name, "course-name"));
    const safeUrl = safeHref(course.url);
    if (safeUrl) {
      info.append(node("span", new URL(safeUrl).hostname, "course-sub"));
    }
    top.append(info, node("span", course.endTime ? `${course.time} – ${course.endTime}` : course.time, "course-time-badge"));

    const meta = node("div", undefined, "course-card-meta");
    const metaLeft = node("div", undefined, "course-meta-left");
    if (course.room) metaLeft.append(node("span", course.room, "course-tag room"));
    const dayStr = [1, 2, 3, 4, 5, 6, 0].filter(d => course.days.includes(d)).map(d => WEEKDAYS[d]).join(" / ");
    metaLeft.append(node("span", dayStr, "course-tag"));
    if (course.startDate || course.endDate) {
      metaLeft.append(node("span", `${course.startDate || "不限"}—${course.endDate || "不限"}`, "course-tag"));
    }
    const toggle = action(course.enabled ? "已启用" : "已停用", async () => {
      const cfg = structuredClone(data.schedule);
      cfg.courses.find(c => c.id === course.id).enabled = !course.enabled;
      await saveSchedule(cfg);
    }, `status-badge${course.enabled ? "" : " off"}`);
    toggle.title = "点击切换启用状态";
    meta.append(metaLeft, toggle);

    const actions = node("div", undefined, "course-card-actions");
    if (safeUrl) {
      const link = node("a", "打开链接 ↗", "btn-glass small");
      link.href = safeUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      actions.append(link);
    }
    actions.append(
      action("编辑", () => openCourseDialog(course), "text-btn"),
      action("删除", async () => {
        if (!confirm(`删除课程“${course.name}”？`)) return;
        const cfg = structuredClone(data.schedule);
        cfg.courses = cfg.courses.filter(c => c.id !== course.id);
        await saveSchedule(cfg);
      }, "text-btn danger")
    );
    card.append(top, meta, actions);
    list.append(card);
  }
}

function courseDisplayList(store, items) {
  const map = new Map();
  for (const c of store.courses || []) {
    if (c.courseCode) map.set(c.courseCode, c.displayCode || c.courseCode);
  }
  for (const item of items || []) {
    if (item.courseCode && !map.has(item.courseCode)) {
      map.set(item.courseCode, item.courseDisplay || item.courseCode);
    }
  }
  return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
}
function formatDueLabel(item) {
  if (!item.dueDateText && item.dueAt === null) return "无截止日期";
  if (item.dueAt !== null) {
    return item.hasTime
      ? dateTime(item.dueAt)
      : `${new Intl.DateTimeFormat("zh-CN", { timeZone: data.schedule.settings.timeZone, month: "2-digit", day: "2-digit" }).format(item.dueAt)} 23:59`;
  }
  return item.dueDateText;
}
function makeExternalLink(label, url, className = "btn-glass small") {
  const safe = safeHref(url);
  if (!safe) return null;
  const link = node("a", label, className);
  link.href = safe;
  link.target = "_blank";
  link.rel = "noreferrer";
  return link;
}

function createCourseBadge(item, colorMap) {
  const codeText = item.courseDisplay || item.courseCode || "自定义";
  const hue = getCourseHue(colorMap, item.courseCode || item.courseDisplay);
  const badge = node("span", undefined, hue === null ? "ass-course-badge is-custom" : "ass-course-badge");
  if (hue !== null) badge.style.setProperty("--course-hue", String(hue));
  badge.append(node("span", codeText, "course-badge-code"));

  let nameText = typeof item.courseName === "string" ? item.courseName.trim() : "";
  const isGenericName = !nameText
    || nameText === "手动添加"
    || nameText === "自定义"
    || nameText === codeText
    || nameText === item.courseCode;
  if (isGenericName) {
    const key = normalizeCourseColorKey(item.courseCode || item.courseDisplay);
    if (key) {
      const matchedCourse = (data.assignments?.courses || []).find(
        c => normalizeCourseColorKey(c?.courseCode || c?.displayCode) === key
      );
      if (matchedCourse?.name) nameText = String(matchedCourse.name).trim();
    }
  }
  if (nameText && nameText !== codeText && nameText !== item.courseCode && nameText !== "手动添加" && nameText !== "自定义") {
    badge.append(node("span", nameText, "course-badge-name"));
    badge.title = `${codeText} · ${nameText}`;
  } else {
    badge.title = codeText;
  }
  return badge;
}

function renderAssignments() {
  const store = data.assignments || emptyAssignmentsStore();
  const settings = data.assignmentSettings || emptyAssignmentSettings();
  const { items, summary } = buildAssignmentViewList(store, Date.now());

  const syncPanel = $("#assignment-sync-panel");
  const status = syncingAssignments ? "syncing" : (store.lastSyncStatus || "idle");
  syncPanel.dataset.status = status;
  const titles = {
    idle: "尚未同步 OLE 作业",
    syncing: "正在同步 OLE 作业…",
    ok: "OLE 作业已同步",
    auth_required: "需要登录 OLE 才能同步",
    error: "同步失败（已保留缓存）"
  };
  $("#ass-sync-title").textContent = titles[status] || titles.idle;
  $("#ass-sync-detail").textContent = syncingAssignments
    ? "正在后台读取课程、作业状态与详情。"
    : (store.lastSyncMessage || "点击右上角按钮即可静默同步。");
  const alarmText = settings.autoSyncEnabled && Number.isFinite(data.assignmentsAlarm?.scheduledTime)
    ? ` · 下次同步 ${durationText(Math.max(0, data.assignmentsAlarm.scheduledTime - Date.now()))}`
    : "";
  const notifySummary = settings.notifyEnabled
    ? `提醒：${(settings.notifyLeadHours || []).length ? settings.notifyLeadHours.map(h => h >= 24 && h % 24 === 0 ? `${h / 24}天` : `${h}h`).join("/") : "仅逾期"}`
    : "提醒：关";
  $("#ass-sync-time").textContent = store.lastSyncAt
    ? `${dateTime(store.lastSyncAt)}${alarmText} · ${notifySummary}`
    : notifySummary;
  $("#ass-go-login").hidden = status !== "auth_required";
  $("#ass-sync-btn").disabled = syncingAssignments;
  $("#ass-empty-sync").disabled = syncingAssignments;

  $("#kpi-pending").textContent = summary.pendingCount;
  $("#kpi-urgent").textContent = summary.urgentCount;
  $("#kpi-overdue").textContent = summary.overdueCount;
  $("#kpi-done").textContent = summary.doneCount;

  const soonest = items.find(i => !i.hidden && !i.done && i.dueAt !== null);
  $("#spotlight-text").textContent = soonest
    ? `${soonest.courseDisplay || "自定义"} · ${soonest.title}（${soonest.countdownText}）`
    : "暂无迫近截止项";

  const filtersWrap = $("#ass-status-filters");
  filtersWrap.replaceChildren();
  const statusTabs = [
    ["pending", `待完成 ${summary.pendingCount}`],
    ["urgent", `紧急与逾期 ${summary.overdueCount + summary.urgentCount}`],
    ["all", `全部 ${summary.totalVisible}`],
    ["done", `已完成 ${summary.doneCount}`],
    ["hidden", `已隐藏 ${summary.hiddenCount}`]
  ];
  for (const [key, label] of statusTabs) {
    filtersWrap.append(
      action(label, () => { assStatusFilter = key; renderAssignments(); }, `filter${assStatusFilter === key ? " active" : ""}`)
    );
  }

  const courses = courseDisplayList(store, items);
  const courseSelect = $("#ass-course-filter");
  const previousCourse = assCourseFilter;
  courseSelect.replaceChildren(new Option("全部课程", "all"), ...courses.map(([code, display]) => new Option(display, code)));
  if (items.some(i => i.source === "manual" && !i.courseCode)) {
    courseSelect.append(new Option("自定义（未填课程）", "__custom__"));
  }
  const hasOption = [...courseSelect.options].some(opt => opt.value === previousCourse);
  assCourseFilter = hasOption ? previousCourse : "all";
  courseSelect.value = assCourseFilter;

  const suggestions = $("#assignment-course-suggestions");
  suggestions.replaceChildren(...courses.map(([, display]) => { const opt = document.createElement("option"); opt.value = display; return opt; }));

  const keyword = assSearchQuery.trim().toLowerCase();
  const filtered = items.filter(item => {
    if (assStatusFilter === "hidden") {
      if (!item.hidden) return false;
    } else {
      if (item.hidden) return false;
      if (assStatusFilter === "pending" && item.done) return false;
      if (assStatusFilter === "urgent" && (item.done || !["overdue", "urgent"].includes(item.urgency))) return false;
      if (assStatusFilter === "done" && !item.done) return false;
    }
    if (assCourseFilter === "__custom__" && item.courseCode) return false;
    if (assCourseFilter !== "all" && assCourseFilter !== "__custom__" && item.courseCode !== assCourseFilter) return false;
    if (keyword) {
      const hay = `${item.title} ${item.courseDisplay} ${item.courseCode} ${item.courseName} ${item.note || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  const list = $("#assignment-list");
  list.replaceChildren();
  $("#assignments-empty").hidden = filtered.length > 0;
  if (!filtered.length) {
    const hasAny = items.length > 0;
    $("#ass-empty-title").textContent = hasAny ? "当前筛选下没有作业" : "还没有作业数据";
    $("#ass-empty-detail").textContent = hasAny
      ? "可切换状态筛选、清空搜索词，或同步最新 OLE 作业。"
      : "点击「同步 OLE」自动拉取课程 DDL，或手动添加自定义截止日期。";
    $("#ass-empty-sync").hidden = hasAny && status === "ok";
  }

  const colorMap = buildCourseColorMap(store);
  for (const item of filtered) {
    const card = node("article", undefined, `assignment-card urgency-${item.urgency}${item.hidden ? " is-hidden" : ""}`);
    const main = node("div", undefined, "ass-card-main");
    const topMeta = node("div", undefined, "ass-meta-row");
    topMeta.append(createCourseBadge(item, colorMap));
    if (item.source === "manual") topMeta.append(node("span", "手动", "ass-tag manual"));
    else if (item.fromCoursePageOnly) topMeta.append(node("span", item.type || "课程页", "ass-tag info"));
    if (item.weight) {
      const wText = item.weight.includes("%") ? item.weight : `${item.weight}%`;
      topMeta.append(node("span", `占 ${wText}`, "ass-tag weight"));
    }
    if (item.submitted) topMeta.append(node("span", "OLE 已提交", "ass-tag submitted"));
    else if (item.manualDone) topMeta.append(node("span", "已标记完成", "ass-tag submitted"));

    main.append(topMeta, node("h3", item.title, "ass-title"));
    if (item.note) main.append(node("p", item.note, "ass-note"));
    if (item.submitted && item.submittedAtText) {
      main.append(node("small", `提交记录：${item.submittedAtText}`, "meta-text"));
    }

    const side = node("div", undefined, "ass-card-side");
    const dueBox = node("div", undefined, "ass-due-box");
    const countdown = node("span", item.countdownText, `urgency-pill urgency-${item.urgency}`);
    countdown.dataset.assCountdownId = item.id;
    dueBox.append(countdown, node("span", `DDL ${formatDueLabel(item)}`, "ass-due-date"));

    const actions = node("div", undefined, "ass-actions");
    const submitLink = makeExternalLink("提交 ↗", item.submitUrl, "btn-glass primary small");
    const questionLink = makeExternalLink("题目", item.questionUrl, "btn-glass small");
    const courseLink = makeExternalLink("课程页", item.courseUrl, "text-btn");
    const manualLink = item.source === "manual" ? makeExternalLink("打开 ↗", item.url, "btn-glass small") : null;
    if (submitLink) actions.append(submitLink);
    if (questionLink) actions.append(questionLink);
    if (manualLink) actions.append(manualLink);
    if (courseLink && !submitLink) actions.append(courseLink);
    if (!item.submitted) {
      actions.append(action(item.manualDone ? "取消完成" : "完成", async () => {
        await command("UPDATE_ASSIGNMENT_OVERRIDE", { id: item.id, done: !item.manualDone });
      }, "text-btn"));
    }
    actions.append(action(item.hidden ? "取消隐藏" : "隐藏", async () => {
      await command("UPDATE_ASSIGNMENT_OVERRIDE", { id: item.id, hidden: !item.hidden });
    }, "text-btn"));
    if (item.source === "manual") {
      actions.append(
        action("编辑", () => openAssignmentDialog(item), "text-btn"),
        action("删除", async () => {
          if (!confirm(`删除手动作业“${item.title}”？`)) return;
          await command("DELETE_MANUAL_ASSIGNMENT", { id: item.id });
          toast("已删除作业。");
        }, "text-btn danger")
      );
    }

    side.append(dueBox, actions);
    card.append(main, side);
    list.append(card);
  }
}

function markNewsItemsRead(ids) {
  const uniqueIds = [...new Set((ids || []).filter(Boolean))];
  if (!uniqueIds.length) return;
  const store = data.assignments || emptyAssignmentsStore();
  if (!store.readNewsIds || typeof store.readNewsIds !== "object") store.readNewsIds = {};
  const now = Date.now();
  for (const id of uniqueIds) {
    store.readNewsIds[id] = now;
    if (newsTypeFilter === "unread") unreadSessionKeepIds.add(id);
  }
  renderCourseNews();
  void send("MARK_NEWS_READ", { ids: uniqueIds })
    .then(updated => { data.assignments = updated; renderCourseNews(); })
    .catch(error => toast(error.message || String(error), true));
}

function renderCourseNews() {
  const store = data.assignments || emptyAssignmentsStore();
  const { items, summary } = buildCourseNewsViewList(store);

  const badge = $("#news-unread-badge");
  badge.textContent = summary.unreadCount > 99 ? "99+" : String(summary.unreadCount);
  badge.hidden = summary.unreadCount === 0;
  $("#news-mark-all-read-btn").hidden = activeWorkspaceTab !== "news" || summary.unreadCount === 0;
  $("#news-empty-sync").disabled = syncingAssignments;

  const filtersWrap = $("#news-type-filters");
  filtersWrap.replaceChildren();
  const tabs = [
    ["all", `全部 ${summary.totalCount}`],
    ["exam", `考试 / Test ${summary.examCount}`],
    ["unread", `未读 ${summary.unreadCount}`]
  ];
  for (const [key, label] of tabs) {
    filtersWrap.append(
      action(label, () => { unreadSessionKeepIds.clear(); newsTypeFilter = key; renderCourseNews(); }, `filter${newsTypeFilter === key ? " active" : ""}`)
    );
  }

  const courses = courseDisplayList(store, items);
  const courseSelect = $("#news-course-filter");
  const prevCourse = newsCourseFilter;
  courseSelect.replaceChildren(new Option("全部课程", "all"), ...courses.map(([code, display]) => new Option(display, code)));
  newsCourseFilter = [...courseSelect.options].some(opt => opt.value === prevCourse) ? prevCourse : "all";
  courseSelect.value = newsCourseFilter;

  const keyword = newsSearchQuery.trim().toLowerCase();
  const filtered = items.filter(item => {
    if (newsTypeFilter === "exam" && !item.isExam) return false;
    if (newsTypeFilter === "unread" && item.read && !unreadSessionKeepIds.has(item.id)) return false;
    if (newsCourseFilter !== "all" && item.courseCode !== newsCourseFilter) return false;
    if (keyword) {
      const hay = `${item.title} ${item.bodyText || ""} ${item.courseDisplay || ""} ${item.courseCode || ""} ${item.courseName || ""} ${item.author || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  const list = $("#news-list");
  list.replaceChildren();
  const empty = $("#news-empty");
  empty.hidden = filtered.length > 0;
  if (!filtered.length) {
    const hasAny = items.length > 0;
    $("#news-empty-title").textContent = hasAny ? "当前筛选下没有公告" : "还没有课程公告";
    $("#news-empty-detail").textContent = hasAny
      ? "可切换分类筛选、清空搜索词，或重新同步最新公告。"
      : "点击「同步 OLE」自动拉取各门课程的 Course News。";
    $("#news-empty-sync").hidden = hasAny && store.lastSyncStatus === "ok";
  }

  const colorMap = buildCourseColorMap(store);
  for (const item of filtered) {
    const isExpanded = expandedNewsIds.has(item.id);
    const cardClass = `news-card${item.read ? " is-read" : " is-unread"}${item.isExam ? " is-exam" : ""}`;
    const card = node("article", undefined, cardClass);

    const head = node("div", undefined, "news-card-head");
    const metaRow = node("div", undefined, "news-meta-row");
    metaRow.append(createCourseBadge(item, colorMap));
    if (!item.read) metaRow.append(node("span", "未读", "news-tag unread"));
    for (const tag of item.tags || []) {
      metaRow.append(node("span", tag.label, `news-tag ${tag.type}`));
    }
    head.append(metaRow, node("span", item.publishedText || "未知时间", "news-date"));

    const toggleExpand = () => {
      if (expandedNewsIds.has(item.id)) {
        expandedNewsIds.delete(item.id);
        renderCourseNews();
      } else {
        expandedNewsIds.add(item.id);
        if (!item.read) markNewsItemsRead([item.id]);
        else renderCourseNews();
      }
    };

    const titleEl = node("h3", item.title, "news-title");
    titleEl.addEventListener("click", toggleExpand);
    card.append(head, titleEl);

    if (isExpanded) {
      card.append(node("div", item.bodyText || "该公告暂无正文预览，请点击「查看原公告」查看完整内容。", "news-body-full"));
      if (item.author) {
        card.append(node("small", `发布人：${item.author}`, "meta-text"));
      }
      if (item.attachments?.length) {
        const attachWrap = node("div", undefined, "news-attachments");
        for (const att of item.attachments) {
          const attLink = makeExternalLink(`📎 ${att.name} ↗`, att.url, "news-attachment-link");
          if (attLink) attachWrap.append(attLink);
        }
        if (attachWrap.childNodes.length) card.append(attachWrap);
      }
    } else if (item.previewText) {
      card.append(node("p", item.previewText, "news-preview"));
    }

    const actions = node("div", undefined, "news-actions");
    const leftActions = node("div", undefined, "news-actions-left");
    const rightActions = node("div", undefined, "news-actions-right");

    const expandBtn = node("button", isExpanded ? "收起正文" : "展开全文", "btn-glass small");
    expandBtn.type = "button";
    expandBtn.addEventListener("click", toggleExpand);
    leftActions.append(expandBtn);

    if (item.attachments?.length && !isExpanded) {
      leftActions.append(node("span", `附件 ${item.attachments.length}`, "meta-text"));
    }

    const originLink = makeExternalLink("查看原公告 ↗", item.url || item.courseUrl, "text-btn");
    if (originLink) {
      originLink.addEventListener("click", () => {
        if (!item.read) markNewsItemsRead([item.id]);
      });
      rightActions.append(originLink);
    }

    actions.append(leftActions, rightActions);
    card.append(actions);
    list.append(card);
  }
}

function snapshotFromAttendanceItem(item) {
  return {
    key: item.key,
    courseCode: item.courseCode,
    courseDisplay: item.courseDisplay,
    courseName: item.courseName,
    termCode: item.termCode,
    progressUrl: item.progressUrl,
    courseUrl: item.courseUrl,
    records: Array.isArray(item.records) ? item.records : [],
    syncedAt: Number(item.syncedAt) || 0
  };
}

function buildAttendanceRecordListEl(records) {
  const recList = node("div", undefined, "att-record-list");
  for (const rec of records) {
    const row = node("div", undefined, "att-record-row");
    const left = node("div", undefined, "att-record-main");
    left.append(
      node("strong", rec.date || "未知日期"),
      node("span", rec.eventName || (rec.category === "lecture" ? "Lecture" : "Tutorial"), "ass-tag"),
      node("span", rec.group || "", "meta-text")
    );
    if (rec.source === "iattend") left.append(node("span", "iAttend", "ass-tag info"));
    const rightText = [rec.time, rec.submittedAt ? `记录 ${rec.submittedAt}` : ""].filter(Boolean).join(" · ");
    row.append(left, node("span", rightText || "present", "att-record-time"));
    recList.append(row);
  }
  return recList;
}

function buildAttendancePlanBoxEl(item) {
  const p = item.plan;
  if (!p) return null;
  const stateClassMap = {
    achieved: "is-achieved",
    safe: "is-safe",
    warn: "is-warn",
    tight: "is-tight",
    impossible: "is-impossible",
    tracking: "is-tracking",
    needs_total: "is-needs-total"
  };
  const stateLabelMap = {
    achieved: "已达标 ✓",
    safe: "余量充足",
    warn: "仅剩 1 次",
    tight: "零容错",
    impossible: "已无法达标",
    tracking: "目标跟踪中",
    needs_total: "需填总节数"
  };
  const sc = stateClassMap[p.planState] || "is-tracking";
  const box = node("div", undefined, `att-plan-box ${sc}`);
  const head = node("div", undefined, "att-plan-head");
  const left = node("div", undefined, "att-meta-row");
  left.append(
    node("strong", `目标 ${p.targetPercent}%`),
    node("span", stateLabelMap[p.planState] || "跟踪中", `att-plan-badge ${sc}`)
  );
  head.append(left);
  if (p.totalSessions !== null) {
    head.append(node("span", `需 ${p.requiredSessions} / ${p.totalSessions} 节${p.totalSource === "manual" ? "（手动）" : ""}`, "meta-text mono"));
  }
  box.append(head);

  const metrics = node("div", undefined, "att-plan-metrics");
  if (p.planState === "needs_total") {
    metrics.append(node("span", "当前未能从课表识别学期总节数，点击「目标」填写总节数即可算出剩余可缺勤次数。"));
  } else if (p.knownElapsed) {
    if (p.impossible) {
      metrics.append(node("span", `已超额缺勤 ${Math.abs(p.remainingMissAllowance)} 次（最多可缺勤 ${p.maxAllowedMisses} 次，最高可达 ${p.maxPossibleRate}%）`));
    } else if (p.achieved) {
      metrics.append(node("span", `已满足 ${p.requiredSessions} 节要求，剩余可缺勤 ${Math.max(0, p.remainingMissAllowance)} 次（最多 ${p.maxAllowedMisses} 次）`));
    } else {
      metrics.append(node("span", `剩余可缺勤 ${p.remainingMissAllowance} 次（最多 ${p.maxAllowedMisses} 次）`));
      if (p.neededMoreSessions > 0) metrics.append(node("span", `还需出勤 ${p.neededMoreSessions} 节`));
    }
  } else {
    metrics.append(node("span", `最多可缺勤 ${p.maxAllowedMisses} 次`));
    if (!p.achieved && p.neededMoreSessions > 0) metrics.append(node("span", `还需出勤 ${p.neededMoreSessions} 节`));
  }
  box.append(metrics);
  return box;
}

function updateTargetPresetActive() {
  const cur = Number($("#att-target-percent").value);
  document.querySelectorAll("#att-target-presets .att-target-preset-btn").forEach(btn => {
    btn.classList.toggle("is-active", Number(btn.dataset.percent) === cur);
  });
}

function updateTargetLivePreview() {
  const preview = $("#att-target-live-preview");
  preview.className = "att-target-preview";
  if (!targetDialogItem) {
    preview.textContent = "";
    return;
  }
  updateTargetPresetActive();
  const pct = Number($("#att-target-percent").value);
  if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
    preview.textContent = "请输入 1–100 之间的整数目标出勤率。";
    return;
  }
  const rawTotal = $("#att-target-total-override").value.trim();
  let totalOverride = null;
  if (rawTotal !== "") {
    const parsed = Number(rawTotal);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
      preview.textContent = "学期总节数须为 1–200 之间的整数，或留空自动计算。";
      return;
    }
    totalOverride = parsed;
  }
  const plan = computeAttendancePlan({
    targetPercent: pct,
    totalOverride,
    totalPlanned: targetDialogItem.schedule.totalPlanned,
    hasScheduleDates: targetDialogItem.schedule.hasScheduleDates,
    elapsed: targetDialogItem.schedule.elapsed,
    attendedCount: targetDialogItem.attendedCount,
    rate: targetDialogItem.rate
  });
  if (!plan) {
    preview.textContent = "无法计算目标规划。";
    return;
  }
  const clsMap = {
    achieved: "is-achieved",
    safe: "is-safe",
    warn: "is-warn",
    tight: "is-tight",
    impossible: "is-impossible",
    tracking: "is-tracking",
    needs_total: "is-needs-total"
  };
  if (clsMap[plan.planState]) preview.classList.add(clsMap[plan.planState]);
  if (plan.totalSessions === null) {
    preview.textContent = `目标 ${plan.targetPercent}%：请填写本学期总节数，以计算需出勤节数与最多可缺勤次数。`;
    return;
  }
  if (!plan.knownElapsed) {
    preview.textContent = `共 ${plan.totalSessions} 节，目标 ${plan.targetPercent}% 需出勤 ${plan.requiredSessions} 节，最多可缺勤 ${plan.maxAllowedMisses} 次${plan.achieved ? "（已达标）" : `（当前已出勤 ${targetDialogItem.attendedCount} 节，还需 ${plan.neededMoreSessions} 节）`}。`;
    return;
  }
  if (plan.impossible) {
    preview.textContent = `共 ${plan.totalSessions} 节，需出勤 ${plan.requiredSessions} 节（最多可缺勤 ${plan.maxAllowedMisses} 次）。目前已超额缺勤 ${Math.abs(plan.remainingMissAllowance)} 次，即使后续全勤最高可达 ${plan.maxPossibleRate}%。`;
    return;
  }
  preview.textContent = `共 ${plan.totalSessions} 节，需出勤 ${plan.requiredSessions} 节（最多可缺勤 ${plan.maxAllowedMisses} 次）。${plan.achieved ? "目前已达标！" : `还需出勤 ${plan.neededMoreSessions} 节，`}当前剩余可缺勤 ${plan.remainingMissAllowance} 次。`;
}

function openTargetDialog(item) {
  targetDialogItem = item;
  $("#att-target-form").reset();
  $("#att-target-title").textContent = item.target ? "调整出勤率目标" : "设置出勤率目标";
  $("#att-target-clear-btn").hidden = !item.target;
  const store = data.assignments || emptyAssignmentsStore();
  const colorMap = buildCourseColorMap({
    ...store,
    courses: [...(store.courses || []), { courseCode: item.courseCode, displayCode: item.courseDisplay }]
  });
  $("#att-target-course-label").replaceChildren(
    createCourseBadge(item, colorMap),
    node("span", `已出勤 ${item.attendedCount} 节${item.schedule.hasScheduleDates ? ` · 已上 ${item.schedule.elapsed} 节` : ""}`, "meta-text")
  );
  const presetsWrap = $("#att-target-presets");
  presetsWrap.replaceChildren();
  for (const pct of [70, 75, 80, 85, 90, 100]) {
    const btn = node("button", `${pct}%`, "att-target-preset-btn");
    btn.type = "button";
    btn.dataset.percent = String(pct);
    btn.addEventListener("click", () => {
      $("#att-target-percent").value = String(pct);
      updateTargetLivePreview();
    });
    presetsWrap.append(btn);
  }
  $("#att-target-percent").value = String(item.target?.targetPercent ?? 80);
  $("#att-target-total-override").value = item.target?.totalOverride ? String(item.target.totalOverride) : "";
  $("#att-target-total-hint").textContent = item.schedule.totalPlanned !== null
    ? `课表自动识别本学期共 ${item.schedule.totalPlanned} 节，留空即可直接使用。`
    : "当前未识别到课表总节数，建议手动填入本学期总节数。";
  updateTargetLivePreview();
  $("#att-target-dialog").showModal();
}

function renderArchivePickList() {
  const store = data.assignments || emptyAssignmentsStore();
  const view = buildAttendanceProgressView({
    courses: store.courses || [],
    attendanceByCourse: store.attendanceByCourse || {},
    attendanceArchive: store.attendanceArchive,
    attendanceTargets: store.attendanceTargets || {},
    scheduleCourses: data.schedule.courses || [],
    now: Date.now(),
    timeZone: data.schedule.settings.timeZone || "Asia/Hong_Kong"
  });
  const list = $("#att-pick-folder-list");
  list.replaceChildren();
  if (!view.folders.length) {
    list.append(node("div", "还没有归档文件夹，请在下方输入名字新建一个（如：2026 秋、已结课）。", "att-pick-empty"));
    archivePickSelectedFolderId = "";
    $("#att-pick-confirm-btn").disabled = true;
    return;
  }
  if (!view.folders.some(f => f.id === archivePickSelectedFolderId)) {
    archivePickSelectedFolderId = view.folders[0].id;
  }
  for (const folder of view.folders) {
    const selected = folder.id === archivePickSelectedFolderId;
    const label = node("label", undefined, selected ? "att-pick-folder-option is-selected" : "att-pick-folder-option");
    const left = node("span", undefined, "att-pick-folder-left");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "att-pick-folder";
    radio.value = folder.id;
    radio.checked = selected;
    radio.addEventListener("change", () => {
      archivePickSelectedFolderId = folder.id;
      renderArchivePickList();
    });
    left.append(radio, node("span", folder.name));
    label.append(left, node("span", `${folder.courseCount} 门`, "pill-count"));
    list.append(label);
  }
  $("#att-pick-confirm-btn").disabled = !archivePickSelectedFolderId;
}

function openArchivePickDialog(item) {
  archivePickTarget = item;
  archivePickSelectedFolderId = item.folderId || "";
  $("#att-pick-new-folder-name").value = "";
  $("#att-pick-title").textContent = item.folderId ? "移动到其他归档夹" : "归档课程";
  $("#att-pick-unarchive-btn").hidden = !item.folderId;

  const store = data.assignments || emptyAssignmentsStore();
  const colorMap = buildCourseColorMap({
    ...store,
    courses: [...(store.courses || []), { courseCode: item.courseCode, displayCode: item.courseDisplay }]
  });
  $("#att-pick-course-label").replaceChildren(
    createCourseBadge(item, colorMap),
    node("span", `${item.termCode ? `学期 ${item.termCode} · ` : ""}${item.attendedCount} 节出勤`, "meta-text")
  );
  renderArchivePickList();
  $("#att-archive-pick-dialog").showModal();
}

function renderArchiveDrawer(view) {
  const { archivedItems, deletedItems, folders } = view;
  if (archiveDrawerTab !== "all" && archiveDrawerTab !== "deleted" && !folders.some(f => f.id === archiveDrawerTab)) {
    archiveDrawerTab = "all";
  }

  const tabsWrap = $("#att-archive-folder-tabs");
  tabsWrap.replaceChildren();
  tabsWrap.append(action(`全部已归档 ${archivedItems.length}`, () => { archiveDrawerTab = "all"; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === "all" ? " active" : ""}`));
  for (const folder of folders) {
    tabsWrap.append(action(`${folder.name} ${folder.courseCount}`, () => { archiveDrawerTab = folder.id; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === folder.id ? " active" : ""}`));
  }
  tabsWrap.append(action(`已移除 ${deletedItems.length}`, () => { archiveDrawerTab = "deleted"; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === "deleted" ? " active" : ""}`));

  const activeFolder = folders.find(f => f.id === archiveDrawerTab) || null;
  $("#att-folder-manage-bar").hidden = !activeFolder;
  if (activeFolder) {
    $("#att-folder-manage-name").textContent = `${activeFolder.name}（${activeFolder.courseCount} 门课程）`;
  }

  const isDeletedView = archiveDrawerTab === "deleted";
  const filtered = isDeletedView
    ? deletedItems
    : archiveDrawerTab === "all"
      ? archivedItems
      : archivedItems.filter(i => i.folderId === archiveDrawerTab);

  const list = $("#att-archive-course-list");
  list.replaceChildren();
  const empty = $("#att-archive-empty");
  empty.hidden = filtered.length > 0;
  if (!filtered.length) {
    if (isDeletedView) {
      $("#att-archive-empty-title").textContent = "没有已移除的课程";
      $("#att-archive-empty-detail").textContent = "从考勤进度删除的课程会暂存在这里，可随时恢复。";
    } else if (activeFolder) {
      $("#att-archive-empty-title").textContent = `“${activeFolder.name}”还是空的`;
      $("#att-archive-empty-detail").textContent = "回到「考勤进度」点击课程卡片的「归档」，即可把课程放进这个文件夹。";
    } else {
      $("#att-archive-empty-title").textContent = "暂无归档课程";
      $("#att-archive-empty-detail").textContent = "可先在上方新建自定义归档夹，再从「考勤进度」归档往期课程。";
    }
    return;
  }

  const store = data.assignments || emptyAssignmentsStore();
  const colorMap = buildCourseColorMap({
    ...store,
    courses: [
      ...(store.courses || []),
      ...filtered.map(i => ({ courseCode: i.courseCode, displayCode: i.courseDisplay }))
    ]
  });

  for (const item of filtered) {
    const card = node("article", undefined, "att-card is-ole-only");
    const head = node("div", undefined, "att-card-head");
    const metaRow = node("div", undefined, "att-meta-row");
    metaRow.append(createCourseBadge(item, colorMap));
    if (item.termCode) metaRow.append(node("span", `学期 ${item.termCode}`, "ass-tag"));
    if (!isDeletedView && item.folderName) metaRow.append(node("span", item.folderName, "ass-tag info"));
    const scoreBox = node("div", undefined, "att-score-box");
    scoreBox.append(node("span", `${item.attendedCount} 节出勤`, "att-fraction"));
    head.append(metaRow, scoreBox);
    card.append(head);

    const breakdown = node("div", undefined, "att-breakdown-row");
    breakdown.append(
      node("span", `Lecture ${item.lectureAttended} 节`, "att-chip"),
      node("span", `Tutorial/Lab ${item.tutorialAttended} 节`, "att-chip")
    );
    if (item.source === "snapshot") breakdown.append(node("span", "本地快照", "meta-text"));
    card.append(breakdown);

    const isExpanded = expandedArchiveKeys.has(item.key);
    if (isExpanded && item.records.length > 0) {
      card.append(buildAttendanceRecordListEl(item.records));
    }

    const actions = node("div", undefined, "att-card-actions");
    const leftActions = node("div", undefined, "news-actions-left");
    const rightActions = node("div", undefined, "news-actions-right");
    if (item.records.length > 0) {
      const expandBtn = node("button", isExpanded ? "收起明细" : `明细 (${item.records.length})`, "btn-glass small");
      expandBtn.type = "button";
      expandBtn.addEventListener("click", () => {
        if (expandedArchiveKeys.has(item.key)) expandedArchiveKeys.delete(item.key);
        else expandedArchiveKeys.add(item.key);
        renderArchiveDrawer(view);
      });
      leftActions.append(expandBtn);
    }

    if (isDeletedView) {
      rightActions.append(action("恢复到考勤进度", async () => {
        const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "restore_course", courseKey: item.key });
        data.assignments = res.store;
        renderAttendanceProgress();
        toast(`已恢复“${item.courseDisplay}”。`);
      }, "btn-glass primary small"));
    } else {
      rightActions.append(
        action("换归档夹", () => openArchivePickDialog(item), "btn-glass small"),
        action("移回主列表", async () => {
          const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "unarchive_course", courseKey: item.key });
          data.assignments = res.store;
          renderAttendanceProgress();
          toast(`已将“${item.courseDisplay}”移回主列表。`);
        }, "text-btn"),
        action("删除", async () => {
          if (!confirm(`确定从归档库删除“${item.courseDisplay}”吗？误删可在「已移除」中恢复。`)) return;
          const res = await send("MANAGE_ATTENDANCE_ARCHIVE", {
            action: "delete_course",
            courseKey: item.key,
            snapshot: snapshotFromAttendanceItem(item)
          });
          data.assignments = res.store;
          renderAttendanceProgress();
          toast(`已删除“${item.courseDisplay}”。`);
        }, "text-btn danger")
      );
    }
    const progressLink = makeExternalLink("OLE ↗", item.progressUrl || item.courseUrl, "text-btn");
    if (progressLink) rightActions.append(progressLink);

    actions.append(leftActions, rightActions);
    card.append(actions);
    list.append(card);
  }
}

function renderAttendanceProgress() {
  const store = data.assignments || emptyAssignmentsStore();
  const view = buildAttendanceProgressView({
    courses: store.courses || [],
    attendanceByCourse: store.attendanceByCourse || {},
    attendanceArchive: store.attendanceArchive,
    attendanceTargets: store.attendanceTargets || {},
    scheduleCourses: data.schedule.courses || [],
    now: Date.now(),
    timeZone: data.schedule.settings.timeZone || "Asia/Hong_Kong"
  });
  const { items, summary, archiveSummary } = view;

  $("#att-archive-count").textContent = String(archiveSummary.archivedCount);
  const badge = $("#att-tab-badge");
  const badgeVal = summary.missedCount > 0 ? summary.missedCount : summary.totalAttended;
  badge.textContent = badgeVal > 99 ? "99+" : String(badgeVal);
  badge.hidden = badgeVal === 0;

  $("#att-kpi-attended").textContent = String(summary.activeCourseCount > 0 ? summary.matchedAttended : summary.totalAttended);
  $("#att-kpi-elapsed").textContent = summary.activeCourseCount > 0 ? String(summary.totalElapsed) : "—";
  $("#att-kpi-rate").textContent = summary.overallRate !== null ? `${summary.overallRate}%` : "—";
  $("#att-kpi-missed").textContent = String(summary.missedCount);

  const activeCount = items.filter(i => i.schedule.hasScheduleDates && i.schedule.elapsed > 0).length;
  const missedCourseCount = items.filter(i => i.missedSessions.length > 0).length;
  const oleOnlyCount = items.filter(i => i.status === "ole_only").length;

  const filtersWrap = $("#att-status-filters");
  filtersWrap.replaceChildren();
  const filterDefs = [
    ["all", `全部 ${items.length}`],
    ["active", `进行中 ${activeCount}`],
    ["missed", `有未记录 ${missedCourseCount}`],
    ["ole_only", `仅 OLE 记录 ${oleOnlyCount}`]
  ];
  for (const [key, label] of filterDefs) {
    filtersWrap.append(action(label, () => { attStatusFilter = key; renderAttendanceProgress(); }, `filter${attStatusFilter === key ? " active" : ""}`));
  }

  const keyword = attSearchQuery.trim().toLowerCase();
  const filtered = items.filter(item => {
    if (attStatusFilter === "active" && !(item.schedule.hasScheduleDates && item.schedule.elapsed > 0)) return false;
    if (attStatusFilter === "missed" && item.missedSessions.length === 0) return false;
    if (attStatusFilter === "ole_only" && item.status !== "ole_only") return false;
    if (keyword) {
      const hay = `${item.courseDisplay} ${item.courseCode} ${item.courseName} ${item.termCode}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  const list = $("#attendance-list");
  list.replaceChildren();
  const empty = $("#attendance-empty");
  empty.hidden = filtered.length > 0;
  if (!filtered.length) {
    const hasAny = items.length > 0;
    $("#att-empty-title").textContent = hasAny ? "当前筛选下没有课程" : "还没有考勤进度数据";
    $("#att-empty-detail").textContent = hasAny
      ? "可切换状态筛选或清空搜索关键词。"
      : "点击「同步 OLE」读取各门课程的 My Progress 出勤记录，并结合课表计算已上课次与出勤目标。";
    $("#att-empty-sync").hidden = hasAny && store.lastSyncStatus === "ok";
  }

  const colorMap = buildCourseColorMap({
    ...store,
    courses: [
      ...(store.courses || []),
      ...items.map(i => ({ courseCode: i.courseCode, displayCode: i.courseDisplay }))
    ]
  });

  const statusLabels = {
    good: "出勤良好",
    warn: "需留意",
    risk: "缺勤偏多",
    upcoming: "尚未开课",
    ole_only: "仅 OLE 记录",
    empty: "暂无记录"
  };

  for (const item of filtered) {
    const statusClass = item.status === "good" ? "is-good"
      : item.status === "warn" ? "is-warn"
      : item.status === "risk" ? "is-risk"
      : item.status === "upcoming" ? "is-upcoming"
      : item.status === "ole_only" ? "is-ole-only"
      : "";
    const card = node("article", undefined, `att-card${statusClass ? ` ${statusClass}` : ""}`);

    const head = node("div", undefined, "att-card-head");
    const metaRow = node("div", undefined, "att-meta-row");
    metaRow.append(createCourseBadge(item, colorMap));
    if (item.termCode) metaRow.append(node("span", `学期 ${item.termCode}`, "ass-tag"));
    else if (item.source === "schedule") metaRow.append(node("span", "课表", "ass-tag info"));

    const scoreBox = node("div", undefined, "att-score-box");
    const fractionText = item.schedule.hasScheduleDates && item.schedule.elapsed > 0
      ? `${item.attendedCount} / ${item.schedule.elapsed} 节`
      : item.status === "upcoming"
        ? `0 / 0（共 ${item.schedule.totalPlanned} 节）`
        : `${item.attendedCount} 节`;
    scoreBox.append(node("span", fractionText, "att-fraction"));
    const pillText = item.rate !== null ? `${item.rate}% · ${statusLabels[item.status]}` : statusLabels[item.status];
    scoreBox.append(node("span", pillText, `att-rate-pill${statusClass ? ` ${statusClass}` : ""}`));
    head.append(metaRow, scoreBox);
    card.append(head);

    if (item.rate !== null || (item.plan?.totalSessions > 0)) {
      const track = node("div", undefined, "att-bar-track");
      const fillWidth = item.rate !== null
        ? item.rate
        : (item.plan?.totalSessions ? Math.min(100, Math.round((item.attendedCount / item.plan.totalSessions) * 100)) : 0);
      const fill = node("div", undefined, `att-bar-fill${statusClass ? ` ${statusClass}` : ""}`);
      fill.style.width = `${fillWidth}%`;
      track.append(fill);
      if (item.target?.targetPercent) {
        const tick = node("span", undefined, "att-bar-target-tick");
        tick.style.left = `${item.target.targetPercent}%`;
        tick.title = `目标出勤率 ${item.target.targetPercent}%`;
        track.append(tick);
      }
      card.append(track);
    }

    const planBox = buildAttendancePlanBoxEl(item);
    if (planBox) card.append(planBox);

    const breakdown = node("div", undefined, "att-breakdown-row");
    if (item.schedule.hasScheduleDates && item.schedule.elapsed > 0) {
      breakdown.append(
        node("span", `Lecture ${item.lectureAttended} / ${item.schedule.lectureElapsed}`, "att-chip"),
        node("span", `Tutorial/Lab ${item.tutorialAttended} / ${item.schedule.tutorialElapsed}`, "att-chip")
      );
      if (item.schedule.totalPlanned !== null) {
        breakdown.append(node("span", `学期进度 已上 ${item.schedule.elapsed} / 共 ${item.schedule.totalPlanned} 节`, "att-chip"));
      }
    } else if (item.status === "upcoming") {
      if (item.schedule.lecturePlanned !== null) breakdown.append(node("span", `Lecture 共 ${item.schedule.lecturePlanned} 节`, "att-chip"));
      if (item.schedule.tutorialPlanned !== null) breakdown.append(node("span", `Tutorial/Lab 共 ${item.schedule.tutorialPlanned} 节`, "att-chip"));
      if (item.schedule.firstDate) breakdown.append(node("span", `开课 ${item.schedule.firstDate}`, "att-chip"));
    } else {
      breakdown.append(
        node("span", `Lecture ${item.lectureAttended} 节`, "att-chip"),
        node("span", `Tutorial/Lab ${item.tutorialAttended} 节`, "att-chip")
      );
      if (!item.schedule.hasSchedule) {
        breakdown.append(node("span", "未匹配当前课表（仅展示 OLE 记录）", "meta-text"));
      }
    }
    card.append(breakdown);

    if (item.missedSessions.length > 0) {
      const preview = item.missedSessions.slice(0, 4).map(s => `${s.date} ${s.category === "lecture" ? "Lecture" : "Tutorial/Lab"}`).join("、");
      const more = item.missedSessions.length > 4 ? ` 等 ${item.missedSessions.length} 节` : "";
      card.append(node("div", `未匹配出勤记录 ${item.missedSessions.length} 节：${preview}${more}`, "att-missed-box"));
    }

    const isExpanded = expandedAttendanceKeys.has(item.key);
    if (isExpanded && item.records.length > 0) {
      card.append(buildAttendanceRecordListEl(item.records));
    }

    const actions = node("div", undefined, "att-card-actions");
    const leftActions = node("div", undefined, "news-actions-left");
    const rightActions = node("div", undefined, "news-actions-right");
    if (item.records.length > 0) {
      const expandBtn = node("button", isExpanded ? "收起明细" : `展开出勤明细 (${item.records.length})`, "btn-glass small");
      expandBtn.type = "button";
      expandBtn.addEventListener("click", () => {
        if (expandedAttendanceKeys.has(item.key)) expandedAttendanceKeys.delete(item.key);
        else expandedAttendanceKeys.add(item.key);
        renderAttendanceProgress();
      });
      leftActions.append(expandBtn);
    } else if (item.status === "upcoming") {
      leftActions.append(node("span", "开课并同步 OLE 后自动比对", "meta-text"));
    }
    const progressLink = makeExternalLink("打开 OLE Progress ↗", item.progressUrl || item.courseUrl, "text-btn");
    if (progressLink) rightActions.append(progressLink);
    rightActions.append(
      action(item.target ? `目标 ${item.target.targetPercent}%` : "设目标", () => openTargetDialog(item), "btn-glass small"),
      action("归档", () => openArchivePickDialog(item), "btn-glass small"),
      action("删除", async () => {
        if (!confirm(`确定从考勤进度中删除“${item.courseDisplay}”吗？\n删除后同步 OLE 不会重新出现，且不会影响你的每周课表；误删可在「归档库 → 已移除」中恢复。`)) return;
        const res = await send("MANAGE_ATTENDANCE_ARCHIVE", {
          action: "delete_course",
          courseKey: item.key,
          snapshot: snapshotFromAttendanceItem(item)
        });
        data.assignments = res.store;
        renderAttendanceProgress();
        toast("已从考勤进度中删除。");
      }, "text-btn danger")
    );
    actions.append(leftActions, rightActions);
    card.append(actions);

    list.append(card);
  }
  renderArchiveDrawer(view);
}

function render() {
  renderClock();
  renderOleSession();
  renderCourses();
  renderAssignments();
  renderCourseNews();
  renderAttendanceProgress();
  const s = data.schedule.settings;
  $("#class-reminder-toggle").checked = Boolean(s.classReminderEnabled);
  $("#class-reminder-label").textContent = s.classReminderEnabled ? "课前提醒已开" : "提醒已关";
  $("#class-reminder-hint").textContent = s.classReminderEnabled
    ? `上课前 ${s.classReminderLeadMinutes} 分钟发送系统提醒`
    : "可在设置中调整提前提醒分钟数";
  if (!settingsDirty) {
    $("#time-zone").value = s.timeZone;
    $("#class-reminder-lead").value = s.classReminderLeadMinutes;
    $("#class-reminder-setting").checked = Boolean(s.classReminderEnabled);
  }
}

function refreshCountdowns() {
  const nodes = document.querySelectorAll("[data-ass-countdown-id]");
  if (!nodes.length) return;
  const { items } = buildAssignmentViewList(data.assignments || emptyAssignmentsStore(), Date.now());
  const byId = new Map(items.map(item => [item.id, item]));
  for (const el of nodes) {
    const item = byId.get(el.dataset.assCountdownId);
    if (!item) continue;
    el.textContent = item.countdownText;
    el.className = `urgency-pill urgency-${item.urgency}`;
  }
}

// Dialog helpers
function openCourseDialog(course = null) {
  editCourseId = course?.id || null;
  $("#course-form").reset();
  $("#course-delete-btn").hidden = !course;
  $("#course-dialog-title").textContent = course ? "编辑课程" : "添加课程";
  $("#course-name").value = course?.name || "";
  $("#course-room").value = course?.room || "";
  $("#course-url").value = course?.url || "";
  $("#course-time").value = course?.time || "09:30";
  $("#course-end-time").value = course?.endTime || "";
  $("#course-start").value = course?.startDate || "";
  $("#course-end").value = course?.endDate || "";
  $("#course-enabled").checked = course?.enabled !== false;
  const todayDay = new Date(`${zonedParts(Date.now(), data.schedule.settings.timeZone).date}T12:00:00Z`).getUTCDay();
  document.querySelectorAll("#course-days input").forEach(input => {
    input.checked = (course?.days || [todayDay]).includes(Number(input.value));
  });
  $("#course-dialog").showModal();
}
function openAssignmentDialog(item = null) {
  editAssignmentId = item?.id || null;
  editAssignmentCreatedAt = item?.createdAt || 0;
  $("#assignment-form").reset();
  $("#assignment-dialog-title").textContent = item ? "编辑手动 DDL" : "手动添加 DDL";
  $("#ass-title").value = item?.title || "";
  $("#ass-course").value = item?.courseCode || "";
  $("#ass-weight").value = item?.weight || "";
  $("#ass-due-date").value = item?.dueDate || "";
  $("#ass-due-time").value = item?.hasTime ? (item?.dueTime || "") : "";
  $("#ass-url").value = item?.url || "";
  $("#ass-note").value = item?.note || "";
  $("#assignment-dialog").showModal();
}
function updateNotifyOptionsState() {
  const enabled = $("#ass-notify-enabled").checked;
  $("#ass-notify-options-wrap").hidden = !enabled;
  document.querySelectorAll('input[name="ass-notify-lead"], #ass-notify-overdue').forEach(input => {
    input.disabled = !enabled;
  });
}
function openAssignmentSettings() {
  const settings = data.assignmentSettings || emptyAssignmentSettings();
  $("#ass-auto-sync").checked = Boolean(settings.autoSyncEnabled);
  $("#ass-auto-interval").value = settings.autoSyncIntervalHours || 6;
  $("#ass-auto-interval-field").hidden = !settings.autoSyncEnabled;
  $("#ass-auto-interval").disabled = !settings.autoSyncEnabled;
  $("#ass-enrich-details").checked = settings.enrichCourseDetails !== false;
  $("#ass-notify-enabled").checked = settings.notifyEnabled !== false;
  const leads = new Set(Array.isArray(settings.notifyLeadHours) ? settings.notifyLeadHours.map(Number) : [72, 24, 3]);
  document.querySelectorAll('input[name="ass-notify-lead"]').forEach(input => {
    input.checked = leads.has(Number(input.value));
  });
  $("#ass-notify-overdue").checked = settings.notifyOverdue !== false;
  updateNotifyOptionsState();
  $("#assignment-settings-dialog").showModal();
}

async function triggerOleCheck() {
  if (checkingOle) return;
  checkingOle = true;
  renderOleSession();
  try {
    data.oleSession = await send("CHECK_OLE_SESSION");
  } finally {
    checkingOle = false;
    renderOleSession();
  }
}
async function triggerAssignmentSync() {
  if (syncingAssignments) return;
  syncingAssignments = true;
  renderAssignments();
  renderCourseNews();
  renderAttendanceProgress();
  try {
    const store = await send("SYNC_ASSIGNMENTS");
    data.assignments = store;
    if (store.lastSyncStatus === "ok") toast(store.lastSyncMessage || "OLE 作业与公告同步完成。");
    else if (store.lastSyncStatus === "auth_required") toast(store.lastSyncMessage || "请先登录 OLE 后再同步。", true);
    else toast(store.lastSyncMessage || "同步失败，请稍后重试。", true);
  } finally {
    syncingAssignments = false;
    await refresh();
  }
}

function currentDashboardUrl() {
  return globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL("dashboard.html") : "";
}
async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
}

// Init weekday checkboxes
for (const day of [1, 2, 3, 4, 5, 6, 0]) {
  const label = node("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = day;
  label.append(input, node("span", WEEKDAYS[day]));
  $("#course-days").append(label);
}

// Event bindings
$("#open-settings-btn").addEventListener("click", () => openDrawer("settings"));
$("#drawer-backdrop").addEventListener("click", closeDrawers);
document.querySelectorAll(".close-drawer").forEach(btn => btn.addEventListener("click", closeDrawers));
document.querySelectorAll(".close-dialog").forEach(btn => btn.addEventListener("click", () => btn.closest("dialog").close()));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && activeDrawer && !document.querySelector("dialog[open]")) {
    closeDrawers();
  }
});
$("#theme-cycle-btn").addEventListener("click", cycleTheme);
window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  if (getThemePref() === "system") applyTheme("system");
});

$("#class-reminder-toggle").addEventListener("change", guarded(async event => {
  const cfg = structuredClone(data.schedule);
  cfg.settings.classReminderEnabled = event.currentTarget.checked;
  await saveSchedule(cfg);
  toast(cfg.settings.classReminderEnabled ? "已开启课前系统通知提醒。" : "已关闭课前提醒。");
}));
$("#ole-recheck").addEventListener("click", guarded(triggerOleCheck));
$("#add-course").addEventListener("click", () => openCourseDialog());
$("#clear-courses-btn").addEventListener("click", guarded(async () => {
  if (!data.schedule.courses.length) return;
  if (!confirm(`确定清空全部 ${data.schedule.courses.length} 门课程吗？此操作不可撤销。`)) return;
  const cfg = structuredClone(data.schedule);
  cfg.courses = [];
  await saveSchedule(cfg);
  toast("已清空全部课表课程。");
}));
$("#course-delete-btn").addEventListener("click", guarded(async () => {
  if (!editCourseId) return;
  const target = data.schedule.courses.find(c => c.id === editCourseId);
  if (!target) { $("#course-dialog").close(); return; }
  if (!confirm(`删除课程“${target.name}”？`)) return;
  const cfg = structuredClone(data.schedule);
  cfg.courses = cfg.courses.filter(c => c.id !== editCourseId);
  await saveSchedule(cfg);
  $("#course-dialog").close();
  toast("已删除课程。");
}));
$("#empty-add-course").addEventListener("click", () => openCourseDialog());
$("#sched-view-grid").addEventListener("click", () => setScheduleViewMode("grid"));
$("#sched-view-list").addEventListener("click", () => setScheduleViewMode("list"));
$("#sched-show-weekend").addEventListener("change", event => { showWeekendColumns = event.currentTarget.checked; renderCourses(); });

// PeopleSoft Schedule Import
function setPsImportStatus(status, message) {
  const el = $("#ps-import-status");
  el.dataset.status = status;
  el.textContent = message;
}
function updatePsConfirmState() {
  const count = document.querySelectorAll("#ps-preview-list input[type='checkbox']:checked").length;
  const btn = $("#ps-confirm-import-btn");
  btn.disabled = count === 0;
  btn.textContent = count ? `确认导入选中课程（${count}）` : "确认导入选中课程";
}
function findExistingScheduleMatch(existingList, item) {
  const sortedDays = [...(item.days || [])].sort((a, b) => a - b).join(",");
  const exact = existingList.find(e =>
    e.name === item.name &&
    e.time === item.time &&
    [...(e.days || [])].sort((a, b) => a - b).join(",") === sortedDays
  );
  if (exact) return exact;
  const codeKey = normalizeCourseColorKey(item.courseCode);
  if (!codeKey) return null;
  const candidates = existingList.filter(e =>
    e.time === item.time &&
    [...(e.days || [])].sort((a, b) => a - b).join(",") === sortedDays &&
    extractCourseCodeKey(e.name) === codeKey
  );
  if (item.section) {
    const secUpper = item.section.toUpperCase();
    const bySection = candidates.find(e => String(e.name || "").toUpperCase().includes(secUpper));
    if (bySection) return bySection;
  }
  return candidates.length === 1 ? candidates[0] : null;
}
function needsScheduleBackfill(existing, item) {
  const endTime = Boolean(item.endTime && existing.endTime !== item.endTime);
  const room = Boolean(!existing.room && item.room);
  const startDate = Boolean(!existing.startDate && item.startDate);
  const endDate = Boolean(!existing.endDate && item.endDate);
  const dateRanges = Boolean(Array.isArray(item.dateRanges) && item.dateRanges.length && JSON.stringify(existing.dateRanges || []) !== JSON.stringify(item.dateRanges));
  return { any: endTime || room || startDate || endDate || dateRanges, endTime };
}
function renderPsPreview(items, termTitle) {
  psParsedItems = Array.isArray(items) ? items : [];
  psTermTitle = termTitle || "";
  const wrap = $("#ps-preview-wrap");
  const list = $("#ps-preview-list");
  list.replaceChildren();
  wrap.hidden = psParsedItems.length === 0;
  $("#ps-term-label").textContent = psTermTitle ? `${psTermTitle} · 共 ${psParsedItems.length} 节` : `共解析 ${psParsedItems.length} 节`;
  $("#ps-select-all").checked = psParsedItems.length > 0;

  const isReplace = $("#ps-import-mode").value === "replace";
  const currentList = isReplace ? [] : data.schedule.courses;

  const colorMap = buildCourseColorMap({
    ...(data.assignments || emptyAssignmentsStore()),
    courses: [...(data.assignments?.courses || []), ...psParsedItems.map(i => ({ courseCode: i.courseCode, displayCode: i.courseDisplay }))]
  });

  psParsedItems.forEach((item, index) => {
    const row = node("label", undefined, "ps-preview-row");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.dataset.psIndex = String(index);
    checkbox.addEventListener("change", () => {
      const boxes = [...document.querySelectorAll("#ps-preview-list input[type='checkbox']")];
      $("#ps-select-all").checked = boxes.length > 0 && boxes.every(b => b.checked);
      updatePsConfirmState();
    });

    const main = node("div", undefined, "ps-preview-main");
    const badge = createCourseBadge({ courseCode: item.courseCode, courseDisplay: item.courseDisplay, courseName: item.courseTitle }, colorMap);
    const titleLine = node("div", undefined, "ps-preview-meta");
    titleLine.append(badge, node("strong", item.section ? `${item.section}${item.component ? ` · ${item.component}` : ""}` : (item.component || "")));

    if (isReplace) {
      titleLine.append(node("span", "新增", "ps-preview-tag is-new"));
    } else {
      const existing = findExistingScheduleMatch(currentList, item);
      if (!existing) {
        titleLine.append(node("span", "新增", "ps-preview-tag is-new"));
      } else {
        const diff = needsScheduleBackfill(existing, item);
        if (diff.any) {
          titleLine.append(node("span", diff.endTime ? "补全结束时间" : "补全教室/日期", "ps-preview-tag is-update"));
        } else {
          titleLine.append(node("span", "已存在", "ps-preview-tag is-same"));
        }
      }
    }

    const meta = node("div", undefined, "ps-preview-meta");
    const dayStr = item.days.map(d => WEEKDAYS[d]).join(" / ");
    const timeStr = item.endTime ? `${item.time} – ${item.endTime}` : item.time;
    meta.append(node("span", `${dayStr} ${timeStr}`, "ps-preview-time"));
    if (item.room) meta.append(node("span", `教室：${item.room}`));
    if (item.startDate || item.endDate) meta.append(node("span", `${item.startDate || "不限"} ~ ${item.endDate || "不限"}`));
    if (item.segmentCount > 1) meta.append(node("span", `已合并 ${item.segmentCount} 段`));

    main.append(titleLine, meta);
    row.append(checkbox, main);
    list.append(row);
  });
  updatePsConfirmState();
}
async function runPsScheduleFetch() {
  if (psFetching) return;
  psFetching = true;
  $("#ps-fetch-btn").disabled = true;
  setPsImportStatus("idle", "正在读取 MyHKMU 课表…");
  try {
    const result = await send("FETCH_PS_SCHEDULE");
    if (result.status === "ok" && result.items?.length) {
      psAwaitingReturnFetch = false;
      const sourceText = result.source === "tab" ? "已从当前打开的 MyHKMU 标签页读取" : "已从 MyHKMU 后台读取";
      const termText = result.termTitle ? `（${result.termTitle}）` : "";
      setPsImportStatus("ok", `${sourceText}${termText}：共识别 ${result.items.length} 节课程。`);
      renderPsPreview(result.items, result.termTitle);
    } else if (result.status === "ok") {
      psAwaitingReturnFetch = false;
      setPsImportStatus("warn", "已读取到页面，但未找到已选（Enrolled）的课程记录。");
      renderPsPreview([], result.termTitle);
    } else if (["auth_required", "term_select", "weekly_view"].includes(result.status)) {
      setPsImportStatus("warn", result.message || "请先打开 MyHKMU 课表 List View 页面。");
      renderPsPreview([], "");
    } else {
      setPsImportStatus("error", result.message || "读取 MyHKMU 课表失败。");
      renderPsPreview([], "");
    }
  } finally {
    psFetching = false;
    $("#ps-fetch-btn").disabled = false;
  }
}
$("#import-ps-schedule-btn").addEventListener("click", () => {
  renderPsPreview([], "");
  $("#ps-import-mode").value = "merge";
  $("#ps-import-dialog").showModal();
  void runPsScheduleFetch().catch(error => setPsImportStatus("error", error.message || String(error)));
});
$("#ps-fetch-btn").addEventListener("click", guarded(runPsScheduleFetch));
$("#ps-open-page-link").addEventListener("click", () => { psAwaitingReturnFetch = true; });
$("#ps-import-dialog").addEventListener("close", () => { psAwaitingReturnFetch = false; });
$("#ps-import-mode").addEventListener("change", () => {
  if (psParsedItems.length) renderPsPreview(psParsedItems, psTermTitle);
});
$("#ps-pick-html-btn").addEventListener("click", () => $("#ps-html-file").click());
$("#ps-html-file").addEventListener("change", guarded(async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > 8 * 1024 * 1024) throw new Error("HTML 文件不能超过 8 MB。");
  const parsed = parsePeopleSoftScheduleHtml(await file.text());
  if (parsed.kind !== "list") {
    const msg = parsed.kind === "weekly"
      ? "所选文件是 Weekly Calendar View，请另存 List View 页面后再导入。"
      : "未能在文件中识别 MyHKMU List View 课表内容。";
    setPsImportStatus("warn", msg);
    renderPsPreview([], "");
    return;
  }
  setPsImportStatus("ok", `已从本地文件解析 ${parsed.items.length} 节课程${parsed.termTitle ? `（${parsed.termTitle}）` : ""}。`);
  renderPsPreview(parsed.items, parsed.termTitle);
}));
$("#ps-select-all").addEventListener("change", event => {
  const checked = event.currentTarget.checked;
  document.querySelectorAll("#ps-preview-list input[type='checkbox']").forEach(box => { box.checked = checked; });
  updatePsConfirmState();
});
$("#ps-confirm-import-btn").addEventListener("click", guarded(async () => {
  const selected = [...document.querySelectorAll("#ps-preview-list input[type='checkbox']:checked")]
    .map(box => psParsedItems[Number(box.dataset.psIndex)])
    .filter(Boolean);
  if (!selected.length) throw new Error("请至少勾选一节课程。");
  const mode = $("#ps-import-mode").value;
  if (mode === "replace" && data.schedule.courses.length && !confirm(`确定用选中的 ${selected.length} 节课程替换现有 ${data.schedule.courses.length} 门课程吗？`)) {
    return;
  }
  const oleCourses = data.assignments?.courses || [];
  const cfg = structuredClone(data.schedule);
  const existingCourses = mode === "replace" ? [] : cfg.courses;
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of selected) {
    const normCode = normalizeCourseColorKey(item.courseCode);
    const matchedOle = normCode
      ? oleCourses.find(c => normalizeCourseColorKey(c.courseCode || c.displayCode) === normCode)
      : null;
    const candidate = {
      id: crypto.randomUUID(),
      name: item.name,
      room: item.room || "",
      days: item.days,
      time: item.time,
      endTime: item.endTime || "",
      url: matchedOle?.url || "",
      startDate: item.startDate || "",
      endDate: item.endDate || "",
      dateRanges: Array.isArray(item.dateRanges) ? item.dateRanges : [],
      enabled: true
    };
    const existing = mode === "replace" ? null : findExistingScheduleMatch(existingCourses, item);
    if (existing) {
      let changed = false;
      if (item.endTime && existing.endTime !== item.endTime) { existing.endTime = item.endTime; changed = true; }
      if (!existing.room && item.room) { existing.room = item.room; changed = true; }
      if (!existing.startDate && item.startDate) { existing.startDate = item.startDate; changed = true; }
      if (!existing.endDate && item.endDate) { existing.endDate = item.endDate; changed = true; }
      if (Array.isArray(item.dateRanges) && item.dateRanges.length && JSON.stringify(existing.dateRanges || []) !== JSON.stringify(item.dateRanges)) {
        existing.dateRanges = item.dateRanges;
        changed = true;
      }
      if (changed) updated++;
      else skipped++;
      continue;
    }
    existingCourses.push(candidate);
    added++;
  }
  cfg.courses = existingCourses;
  await saveSchedule(cfg);
  $("#ps-import-dialog").close();
  if (added === 0 && updated > 0) {
    toast(`已为 ${updated} 节课程自动补全结束时间/教室${skipped ? `，另有 ${skipped} 节已是最新` : ""}。`);
  } else if (added === 0 && updated === 0) {
    toast(`所选 ${skipped} 节课程均已是最新，无需重复导入。`);
  } else {
    toast(`已导入 ${added} 节课程${updated ? `，补全 ${updated} 节结束时间/教室` : ""}${skipped ? `，跳过已存在 ${skipped} 节` : ""}。`);
  }
}));
$("#course-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  const cfg = structuredClone(data.schedule);
  const existing = cfg.courses.find(c => c.id === editCourseId);
  const startDate = $("#course-start").value;
  const endDate = $("#course-end").value;
  const datesChanged = Boolean(existing && (startDate !== (existing.startDate || "") || endDate !== (existing.endDate || "")));
  const course = {
    id: editCourseId || crypto.randomUUID(),
    name: $("#course-name").value.trim(),
    room: $("#course-room").value.trim(),
    url: $("#course-url").value.trim(),
    days: [...document.querySelectorAll("#course-days input:checked")].map(i => Number(i.value)),
    time: $("#course-time").value,
    endTime: $("#course-end-time").value,
    startDate,
    endDate,
    dateRanges: datesChanged ? [] : (existing?.dateRanges || []),
    enabled: $("#course-enabled").checked
  };
  const index = cfg.courses.findIndex(c => c.id === course.id);
  if (index === -1) cfg.courses.push(course);
  else cfg.courses[index] = course;
  await saveSchedule(cfg);
  $("#course-dialog").close();
  toast(editCourseId ? "课程已更新。" : "课程已添加。");
}));

$("#settings-form").addEventListener("input", () => { settingsDirty = true; });
$("#settings-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  const cfg = structuredClone(data.schedule);
  cfg.settings = {
    timeZone: $("#time-zone").value.trim(),
    classReminderLeadMinutes: Number($("#class-reminder-lead").value),
    classReminderEnabled: $("#class-reminder-setting").checked
  };
  await saveSchedule(cfg);
  settingsDirty = false;
  toast("设置已保存。");
}));

$("#tab-btn-assignments").addEventListener("click", () => setWorkspaceTab("assignments"));
$("#tab-btn-news").addEventListener("click", () => setWorkspaceTab("news"));
$("#tab-btn-attendance").addEventListener("click", () => setWorkspaceTab("attendance"));
$("#att-empty-sync").addEventListener("click", guarded(triggerAssignmentSync));
$("#att-search").addEventListener("input", event => { attSearchQuery = event.currentTarget.value; renderAttendanceProgress(); });
$("#att-open-archive-btn").addEventListener("click", () => { openDrawer("archive"); renderAttendanceProgress(); });
const createDrawerFolder = guarded(async () => {
  const input = $("#att-drawer-new-folder-name");
  const name = input.value.trim();
  if (!name) throw new Error("请输入归档夹名称。");
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "create_folder", name });
  input.value = "";
  archiveDrawerTab = res.folder.id;
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(`已新建归档夹“${res.folder.name}”。`);
});
$("#att-drawer-create-folder-btn").addEventListener("click", createDrawerFolder);
$("#att-drawer-new-folder-name").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); void createDrawerFolder(event); }
});
$("#att-rename-folder-btn").addEventListener("click", guarded(async () => {
  const folder = (data.assignments?.attendanceArchive?.folders || []).find(f => f.id === archiveDrawerTab);
  if (!folder) return;
  const nextName = prompt("输入新的归档夹名称：", folder.name);
  if (nextName === null) return;
  const trimmed = nextName.trim();
  if (!trimmed || trimmed === folder.name) return;
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "rename_folder", folderId: folder.id, name: trimmed });
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(`已重命名为“${res.folder.name}”。`);
}));
$("#att-delete-folder-btn").addEventListener("click", guarded(async () => {
  const folder = (data.assignments?.attendanceArchive?.folders || []).find(f => f.id === archiveDrawerTab);
  if (!folder) return;
  if (!confirm(`确定删除归档夹“${folder.name}”吗？\n夹内课程不会被删除，将自动退回到考勤主列表。`)) return;
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "delete_folder", folderId: folder.id });
  archiveDrawerTab = "all";
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(`已删除归档夹“${folder.name}”。`);
}));
const createPickFolder = guarded(async () => {
  const input = $("#att-pick-new-folder-name");
  const name = input.value.trim();
  if (!name) throw new Error("请输入归档夹名称。");
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "create_folder", name });
  input.value = "";
  archivePickSelectedFolderId = res.folder.id;
  data.assignments = res.store;
  renderAttendanceProgress();
  renderArchivePickList();
  toast(`已新建归档夹“${res.folder.name}”。`);
});
$("#att-pick-create-folder-btn").addEventListener("click", createPickFolder);
$("#att-pick-new-folder-name").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); void createPickFolder(event); }
});
$("#att-pick-unarchive-btn").addEventListener("click", guarded(async () => {
  if (!archivePickTarget) return;
  const target = archivePickTarget;
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "unarchive_course", courseKey: target.key });
  data.assignments = res.store;
  $("#att-archive-pick-dialog").close();
  renderAttendanceProgress();
  toast(`已将“${target.courseDisplay}”移回考勤主列表。`);
}));
$("#att-archive-pick-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  if (!archivePickTarget) return;
  if (!archivePickSelectedFolderId) throw new Error("请先选择或新建一个归档文件夹。");
  const target = archivePickTarget;
  const folder = (data.assignments?.attendanceArchive?.folders || []).find(f => f.id === archivePickSelectedFolderId);
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", {
    action: "archive_course",
    courseKey: target.key,
    folderId: archivePickSelectedFolderId,
    snapshot: snapshotFromAttendanceItem(target)
  });
  data.assignments = res.store;
  $("#att-archive-pick-dialog").close();
  renderAttendanceProgress();
  toast(`已归档到“${folder?.name || "归档夹"}”。`);
}));
$("#att-target-percent").addEventListener("input", updateTargetLivePreview);
$("#att-target-total-override").addEventListener("input", updateTargetLivePreview);
$("#att-target-clear-btn").addEventListener("click", guarded(async () => {
  if (!targetDialogItem) return;
  const target = targetDialogItem;
  const res = await send("SAVE_ATTENDANCE_TARGET", { courseKey: target.key, clear: true });
  data.assignments = res.store;
  $("#att-target-dialog").close();
  renderAttendanceProgress();
  toast(`已清除“${target.courseDisplay}”的出勤目标。`);
}));
$("#att-target-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  if (!targetDialogItem) return;
  const target = targetDialogItem;
  const pct = Number($("#att-target-percent").value);
  const rawTotal = $("#att-target-total-override").value.trim();
  const res = await send("SAVE_ATTENDANCE_TARGET", {
    courseKey: target.key,
    targetPercent: pct,
    totalOverride: rawTotal === "" ? null : Number(rawTotal)
  });
  data.assignments = res.store;
  $("#att-target-dialog").close();
  renderAttendanceProgress();
  toast(`已保存“${target.courseDisplay}”目标出勤率 ${pct}%。`);
}));
$("#news-empty-sync").addEventListener("click", guarded(triggerAssignmentSync));
$("#news-course-filter").addEventListener("change", event => { newsCourseFilter = event.currentTarget.value; renderCourseNews(); });
$("#news-search").addEventListener("input", event => { newsSearchQuery = event.currentTarget.value; renderCourseNews(); });
$("#news-mark-all-read-btn").addEventListener("click", guarded(async () => {
  const updated = await send("MARK_NEWS_READ", { all: true });
  unreadSessionKeepIds.clear();
  data.assignments = updated;
  renderCourseNews();
  toast("已将全部公告标记为已读。");
}));
$("#ass-sync-btn").addEventListener("click", guarded(triggerAssignmentSync));
$("#ass-empty-sync").addEventListener("click", guarded(triggerAssignmentSync));
$("#ass-add-btn").addEventListener("click", () => openAssignmentDialog());
$("#ass-empty-add").addEventListener("click", () => openAssignmentDialog());
$("#ass-settings-btn").addEventListener("click", openAssignmentSettings);
$("#ass-test-notify-btn").addEventListener("click", guarded(async () => {
  await send("TEST_NOTIFICATION");
  toast("已发送测试通知，请查看系统右下角弹窗。");
}));
$("#ass-dialog-test-notify").addEventListener("click", guarded(async () => {
  await send("TEST_NOTIFICATION");
  toast("已发送测试通知，请查看系统右下角弹窗。");
}));
$("#ass-notify-enabled").addEventListener("change", updateNotifyOptionsState);
$("#ass-course-filter").addEventListener("change", event => { assCourseFilter = event.currentTarget.value; renderAssignments(); });
$("#ass-search").addEventListener("input", event => { assSearchQuery = event.currentTarget.value; renderAssignments(); });
$("#ass-auto-sync").addEventListener("change", event => {
  const enabled = event.currentTarget.checked;
  $("#ass-auto-interval-field").hidden = !enabled;
  $("#ass-auto-interval").disabled = !enabled;
});
$("#assignment-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  const item = {
    id: editAssignmentId || undefined,
    createdAt: editAssignmentCreatedAt || undefined,
    title: $("#ass-title").value.trim(),
    courseCode: $("#ass-course").value.trim(),
    weight: $("#ass-weight").value.trim(),
    dueDate: $("#ass-due-date").value,
    dueTime: $("#ass-due-time").value,
    url: $("#ass-url").value.trim(),
    note: $("#ass-note").value.trim()
  };
  await command("SAVE_MANUAL_ASSIGNMENT", { item });
  $("#assignment-dialog").close();
  toast(editAssignmentId ? "手动 DDL 已更新。" : "手动 DDL 已添加。");
}));
$("#assignment-settings-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  const current = data.assignmentSettings || emptyAssignmentSettings();
  const notifyLeadHours = [...document.querySelectorAll('input[name="ass-notify-lead"]:checked')].map(input => Number(input.value));
  await send("SET_ASSIGNMENT_SETTINGS", {
    settings: {
      ...current,
      autoSyncEnabled: $("#ass-auto-sync").checked,
      autoSyncIntervalHours: Number($("#ass-auto-interval").value),
      enrichCourseDetails: $("#ass-enrich-details").checked,
      notifyEnabled: $("#ass-notify-enabled").checked,
      notifyLeadHours,
      notifyOverdue: $("#ass-notify-overdue").checked
    }
  });
  $("#assignment-settings-dialog").close();
  await refresh();
  toast("同步与提醒设置已保存。");
}));

$("#shortcut-url").value = currentDashboardUrl() || "请通过扩展图标打开面板后获取地址";
$("#copy-dashboard-url").addEventListener("click", guarded(async () => {
  const url = currentDashboardUrl();
  if (!url) throw new Error("请先加载扩展并通过扩展图标打开面板。");
  await copyText(url);
  toast("已复制面板地址。");
}));

$("#export-config").addEventListener("click", () => {
  const payload = { app: "Campus Hub", exportedAt: new Date().toISOString(), schedule: data.schedule };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `campus-hub-schedule-${zonedParts(Date.now(), data.schedule.settings.timeZone).date}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$("#import-config").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", guarded(async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) throw new Error("配置文件不能超过 2 MB。");
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { throw new Error("JSON 文件格式错误。"); }
  const cfg = validateScheduleConfig(parsed.schedule || parsed);
  if (!confirm(`替换当前课表为 ${cfg.courses.length} 门课程？`)) return;
  settingsDirty = false;
  await saveSchedule(cfg, "IMPORT_SCHEDULE");
  toast("课表已导入。");
}));

// Bootstrap
window.addEventListener("hashchange", handleHashNavigation);
window.addEventListener("focus", () => {
  if (!globalThis.chrome?.runtime?.id) return;
  void refresh()
    .then(() => {
      if (psAwaitingReturnFetch && $("#ps-import-dialog").open && !psFetching) {
        psAwaitingReturnFetch = false;
        return runPsScheduleFetch().catch(error => setPsImportStatus("error", error.message || String(error)));
      }
    })
    .catch(e => toast(e.message, true));
});
applyTheme(getThemePref());
if (globalThis.chrome?.runtime?.id) {
  chrome.storage.onChanged.addListener(() => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { void refresh().catch(e => toast(e.message, true)); }, 100);
  });
  void refresh().then(() => triggerOleCheck()).catch(e => toast(e.message, true));
} else {
  $("#environment-error").hidden = false;
  render();
}
handleHashNavigation();
let countdownTick = 0;
setInterval(() => {
  renderClock();
  if (++countdownTick % 15 === 0) refreshCountdowns();
}, 1000);
