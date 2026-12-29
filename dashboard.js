import { buildAssignmentViewList, buildCourseColorMap, buildCourseNewsViewList, emptyAssignmentSettings, emptyAssignmentsStore, getCourseHue, normalizeCourseColorKey } from "./assignments.js";
import { extractCourseCodeKey, layoutDayEvents, parsePeopleSoftScheduleHtml, parseTimeToMinutes } from "./ps-schedule.js";
import { buildAttendanceProgressView, computeAttendancePlan } from "./attendance-progress.js";
import { emptyScheduleConfig, nextClassOccurrence, validateScheduleConfig } from "./schedule.js";
import { httpUrl, zonedParts } from "./time.js";
import { LANG_KEY, applyI18nToDocument, detectDefaultLang, getDateLocale, getWeekdayLabels, normalizeLang, t } from "./i18n.js";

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
let lastFocusOleCheckAt = 0;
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
  if (typeof el.showPopover === "function") {
    try {
      if (el.matches?.(":popover-open")) el.hidePopover();
      el.showPopover();
    } catch { /* Fallback to hidden toggle below. */ }
  }
  toastTimer = setTimeout(() => {
    if (typeof el.hidePopover === "function") {
      try { el.hidePopover(); } catch { /* Ignore if already closed. */ }
    }
    el.hidden = true;
  }, error ? 6500 : 3800);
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
let currentLang = getLangPref();
function getLangPref() {
  try {
    const raw = localStorage.getItem(LANG_KEY);
    return raw ? normalizeLang(raw) : detectDefaultLang();
  } catch {
    return detectDefaultLang();
  }
}
function hasSavedLangPref() {
  try { return Boolean(localStorage.getItem(LANG_KEY)); } catch { return false; }
}
function tr(key, vars = {}) {
  return t(key, vars, currentLang);
}
function weekdays() {
  return getWeekdayLabels(currentLang);
}
function renderWeekdayInputs(selectedDays = null) {
  const wrap = $("#course-days");
  const checked = new Set(
    selectedDays ?? [...wrap.querySelectorAll("input:checked")].map(i => Number(i.value))
  );
  wrap.replaceChildren();
  const labels = weekdays();
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const label = node("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = day;
    input.checked = checked.has(day);
    label.append(input, node("span", labels[day]));
    wrap.append(label);
  }
}
function updateLangButtons() {
  document.querySelectorAll("#lang-switcher .lang-btn").forEach(btn => {
    const active = btn.dataset.lang === currentLang;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
function setLanguage(lang, persistBackground = true) {
  currentLang = normalizeLang(lang);
  try { localStorage.setItem(LANG_KEY, currentLang); } catch { /* Ignore storage errors. */ }
  updateLangButtons();
  applyI18nToDocument(document, currentLang);
  renderWeekdayInputs();
  applyTheme(getThemePref());
  $("#shortcut-url").value = currentDashboardUrl() || tr("shortcut.urlFallback");
  setWorkspaceTab(activeWorkspaceTab);
  render();
  if (persistBackground && globalThis.chrome?.runtime?.id) {
    void send("SET_LANG", { lang: currentLang }).catch(() => {});
  }
}

async function send(type, values = {}) {
  if (!globalThis.chrome?.runtime?.id) throw new Error(tr("common.openInNewTabErr"));
  const reply = await chrome.runtime.sendMessage({ type, ...values });
  if (!reply?.ok) throw new Error(reply?.error || tr("common.bgNoResponse"));
  return reply.data;
}
async function refresh() {
  data = await send("GET_STATE");
  if (!hasSavedLangPref() && data.lang) {
    currentLang = normalizeLang(data.lang);
    updateLangButtons();
    applyI18nToDocument(document, currentLang);
    renderWeekdayInputs();
  }
  render();
}
async function command(type, values = {}) {
  await send(type, values);
  await refresh();
}
async function saveSchedule(schedule, type = "SAVE_SCHEDULE") {
  const checked = validateScheduleConfig(schedule, currentLang);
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
  return new Intl.DateTimeFormat(getDateLocale(currentLang), {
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
  if (minutes < 60) return tr("duration.minutesLater", { n: minutes });
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? tr("duration.hoursMinutesLater", { h: hours, m: rest }) : tr("duration.hoursLater", { h: hours });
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
  const labels = { dark: tr("theme.dark"), light: tr("theme.light"), system: tr("theme.system") };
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
    ? tr("workspace.subNews")
    : isAtt
      ? tr("workspace.subAttendance")
      : tr("workspace.subAssignments");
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
  $("#date-label").textContent = new Intl.DateTimeFormat(getDateLocale(currentLang), {
    timeZone: zone,
    month: "long",
    day: "numeric",
    weekday: "long"
  }).format(new Date());
  $("#zone-label").textContent = zone;

  const next = nextClassOccurrence(data.schedule);
  const noCourses = data.schedule.courses.length === 0;
  $("#next-countdown").classList.toggle("is-idle", !next);
  $("#hero-import-schedule").hidden = !noCourses;
  $("#hero-add-course").hidden = !noCourses;
  if (next) {
    $("#next-name").textContent = next.course.name;
    const nextTimeRange = next.course.endTime ? `${dateTime(next.at)}–${next.course.endTime}` : dateTime(next.at);
    const roomText = next.course.room ? ` · ${next.course.room}` : "";
    $("#next-detail").textContent = `${nextTimeRange}${roomText}`;
    $("#next-countdown").textContent = tr("hero.approxCountdown", { text: durationText(next.at - Date.now()) });
    const safeUrl = safeHref(next.course.url);
    $("#next-open-link").hidden = !safeUrl;
    if (safeUrl) $("#next-open-link").href = safeUrl;
  } else {
    $("#next-name").textContent = noCourses ? tr("hero.noUpcomingTitle") : tr("hero.noRecentTitle");
    $("#next-detail").textContent = tr("hero.emptyDetail");
    $("#next-countdown").textContent = tr("hero.waiting");
    $("#next-open-link").hidden = true;
  }
}

function renderOleSession() {
  const session = data.oleSession || { status: "unknown", checkedAt: 0, detail: "" };
  const panel = $("#ole-status-panel");
  const status = checkingOle ? "checking" : (session.status || "unknown");
  panel.dataset.status = status;
  const views = {
    checking: [tr("ole.checkingTitle"), tr("ole.checkingDetail")],
    authenticated: [tr("ole.authTitle"), tr("ole.authDetail")],
    login_required: [tr("ole.loginTitle"), tr("ole.loginDetail")],
    error: [tr("ole.errorTitle"), session.detail || tr("ole.errorDetail")],
    unknown: [tr("ole.unknownTitle"), tr("ole.unknownDetail")]
  };
  const [title, detail] = views[status] || views.unknown;
  $("#ole-status-title").textContent = title;
  $("#ole-status-detail").textContent = detail;
  $("#ole-status-time").textContent = session.checkedAt ? tr("ole.checkedAt", { time: dateTime(session.checkedAt) }) : "";
  $("#ole-login-link").classList.toggle("accent", status === "login_required");
  $("#ole-recheck").disabled = checkingOle;
  $("#ole-recheck").textContent = checkingOle ? tr("ole.checkingBtn") : tr("ole.recheckBtn");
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

  const startHour = Number.isFinite(minStart) ? Math.max(7, Math.floor(minStart / 60)) : 8;
  const endHour = Number.isFinite(maxEnd) ? Math.min(23, Math.ceil(maxEnd / 60)) : 19;
  const totalHours = Math.max(1, endHour - startHour);
  const HOUR_PX = 72;
  const totalHeight = totalHours * HOUR_PX;

  const todayDay = new Date(`${zonedParts(Date.now(), data.schedule.settings.timeZone).date}T12:00:00Z`).getUTCDay();

  const dayLabels = weekdays();
  const headRow = node("div", undefined, "tt-head-row");
  headRow.append(node("div", tr("sched.timeCol"), "tt-corner"));
  for (const d of visibleDays) {
    headRow.append(node("div", dayLabels[d], d === todayDay ? "tt-day-head is-today" : "tt-day-head"));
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
      const rawHeight = Math.round(((endMin - startMin) / 60) * HOUR_PX) - 3;
      const isCompact = rawHeight < 48;
      const isNarrow = colCount >= 2;
      const classes = ["tt-event"];
      if (!course.enabled) classes.push("is-disabled");
      if (isNarrow) classes.push("is-narrow");
      if (isCompact) classes.push("is-compact");
      const block = node("button", undefined, classes.join(" "));
      block.type = "button";
      if (hue !== null) block.style.setProperty("--course-hue", String(hue));
      const leftPct = (colIndex / colCount) * 100;
      const widthPct = (1 / colCount) * 100;
      block.style.left = `calc(${leftPct}% + 3px)`;
      block.style.width = `calc(${widthPct}% - 6px)`;
      block.style.top = `${((startMin - startHour * 60) / 60) * HOUR_PX + 1}px`;
      block.style.height = `${Math.max(30, rawHeight)}px`;

      const [titleMain, titleComp] = String(course.name || "").split(/\s*·\s*/);
      const head = node("div", undefined, "tt-event-head");
      head.append(node("span", titleMain || course.name, "tt-event-title"));
      const safeUrl = safeHref(course.url);
      if (safeUrl && !isNarrow && !isCompact) {
        const ext = node("a", "↗", "tt-event-link");
        ext.href = safeUrl;
        ext.target = "_blank";
        ext.rel = "noreferrer";
        ext.title = tr("sched.openCoursePageTitle");
        ext.addEventListener("click", e => e.stopPropagation());
        head.append(ext);
      } else if (!course.enabled && !isCompact && !isNarrow) {
        head.append(node("span", tr("common.disabledShort"), "tt-event-pill"));
      }
      block.append(head);

      const timeLabel = course.endTime
        ? (isNarrow ? `${course.time}–${course.endTime}` : `${course.time} – ${course.endTime}`)
        : course.time;
      block.append(node("span", timeLabel, "tt-event-time"));
      const subText = [titleComp, course.room].filter(Boolean).join(" · ");
      if (subText && !isCompact) block.append(node("span", subText, "tt-event-sub"));
      block.title = `${course.name}\n${timeLabel}${course.room ? `\n${course.room}` : ""}${tr("sched.clickToEdit")}`;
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
  const dayLabels = weekdays();
  for (const day of ["all", 1, 2, 3, 4, 5, 6, 0]) {
    filters.append(
      action(day === "all" ? tr("common.all") : dayLabels[day], () => { dayFilter = day; renderCourses(); }, `filter${dayFilter === day ? " active" : ""}`)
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
    const dayStr = [1, 2, 3, 4, 5, 6, 0].filter(d => course.days.includes(d)).map(d => dayLabels[d]).join(" / ");
    metaLeft.append(node("span", dayStr, "course-tag"));
    if (course.startDate || course.endDate) {
      metaLeft.append(node("span", `${course.startDate || tr("common.unlimited")}—${course.endDate || tr("common.unlimited")}`, "course-tag"));
    }
    const toggle = action(course.enabled ? tr("common.enabled") : tr("common.disabled"), async () => {
      const cfg = structuredClone(data.schedule);
      cfg.courses.find(c => c.id === course.id).enabled = !course.enabled;
      await saveSchedule(cfg);
    }, `status-badge${course.enabled ? "" : " off"}`);
    toggle.title = tr("sched.toggleStatusTitle");
    meta.append(metaLeft, toggle);

    const actions = node("div", undefined, "course-card-actions");
    if (safeUrl) {
      const link = node("a", tr("common.openLink"), "btn-glass small");
      link.href = safeUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      actions.append(link);
    }
    actions.append(
      action(tr("common.edit"), () => openCourseDialog(course), "text-btn"),
      action(tr("common.delete"), async () => {
        if (!confirm(tr("sched.confirmDeleteCourse", { name: course.name }))) return;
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
  if (!item.dueDateText && item.dueAt === null) return tr("ass.dueNoDate");
  if (item.dueAt !== null) {
    return item.hasTime
      ? dateTime(item.dueAt)
      : `${new Intl.DateTimeFormat(getDateLocale(currentLang), { timeZone: data.schedule.settings.timeZone, month: "2-digit", day: "2-digit" }).format(item.dueAt)} 23:59`;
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
  const genericNames = new Set(["手动添加", "手動新增", "Manual", "自定义", "自訂", "Custom"]);
  const rawCode = item.courseDisplay || item.courseCode || "";
  const codeText = !rawCode || genericNames.has(rawCode) ? tr("common.custom") : rawCode;
  const hue = getCourseHue(colorMap, item.courseCode || item.courseDisplay);
  const badge = node("span", undefined, hue === null ? "ass-course-badge is-custom" : "ass-course-badge");
  if (hue !== null) badge.style.setProperty("--course-hue", String(hue));
  badge.append(node("span", codeText, "course-badge-code"));

  let nameText = typeof item.courseName === "string" ? item.courseName.trim() : "";
  const isGenericName = !nameText
    || genericNames.has(nameText)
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
  if (nameText && nameText !== codeText && nameText !== item.courseCode && !genericNames.has(nameText)) {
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
  const { items, summary } = buildAssignmentViewList(store, Date.now(), currentLang);

  const syncPanel = $("#assignment-sync-panel");
  const status = syncingAssignments ? "syncing" : (store.lastSyncStatus || "idle");
  syncPanel.dataset.status = status;
  const titles = {
    idle: tr("sync.idleTitle"),
    syncing: tr("sync.syncingTitle"),
    ok: tr("sync.okTitle"),
    auth_required: tr("sync.authTitle"),
    error: tr("sync.errorTitle")
  };
  $("#ass-sync-title").textContent = titles[status] || titles.idle;
  let syncDetailText = store.lastSyncMessage || tr("sync.idleDetail");
  if (syncingAssignments) {
    syncDetailText = tr("sync.syncingDetail");
  } else if (status === "ok" && store.syncStats) {
    const st = store.syncStats;
    const totalFt = (store.courses || []).filter(c => c?.ftMainUrl).length;
    const detailNote = settings.enrichCourseDetails
      ? tr("sync.detailNote", {
        enriched: st.enrichedCourses || 0,
        total: totalFt,
        failed: st.failedCourses ? tr("sync.failedNote", { n: st.failedCourses }) : ""
      })
      : "";
    syncDetailText = tr("sync.summary", {
      courses: st.courseCount ?? (store.courses || []).length,
      ole: st.totalOle ?? (store.oleItems || []).length,
      news: st.totalNews ?? (store.courseNews || []).length,
      att: st.totalAttendanceRecords ?? 0,
      detail: detailNote
    });
  } else if (status === "auth_required") {
    syncDetailText = tr("sync.authRequiredMsg");
  }
  $("#ass-sync-detail").textContent = syncDetailText;
  const alarmText = settings.autoSyncEnabled && Number.isFinite(data.assignmentsAlarm?.scheduledTime)
    ? tr("sync.nextSync", { text: durationText(Math.max(0, data.assignmentsAlarm.scheduledTime - Date.now())) })
    : "";
  const notifySummary = settings.notifyEnabled
    ? tr("sync.notifyPrefix", {
      text: (settings.notifyLeadHours || []).length
        ? settings.notifyLeadHours.map(h => h >= 24 && h % 24 === 0 ? tr("sync.unitDays", { n: h / 24 }) : tr("sync.unitHours", { n: h })).join("/")
        : tr("sync.notifyOnlyOverdue")
    })
    : tr("sync.notifyOff");
  $("#ass-sync-time").textContent = store.lastSyncAt
    ? `${dateTime(store.lastSyncAt)}${alarmText} · ${notifySummary}`
    : notifySummary;
  const needLogin = status === "auth_required" || data.oleSession?.status === "login_required";
  $("#ass-go-login").hidden = !needLogin;
  $("#ass-go-login").className = needLogin ? "btn-glass primary small" : "btn-glass small accent";
  $("#ass-sync-btn").classList.toggle("primary", !needLogin);
  const syncBtnText = syncingAssignments ? tr("sync.syncingBtn") : tr("common.syncOle");
  $("#ass-sync-btn").textContent = syncBtnText;
  $("#ass-empty-sync").textContent = syncBtnText;
  $("#news-empty-sync").textContent = syncBtnText;
  $("#att-empty-sync").textContent = syncBtnText;
  $("#ass-sync-btn").disabled = syncingAssignments;
  $("#ass-empty-sync").disabled = syncingAssignments;

  $("#kpi-pending").textContent = summary.pendingCount;
  $("#kpi-urgent").textContent = summary.urgentCount;
  $("#kpi-overdue").textContent = summary.overdueCount;
  $("#kpi-done").textContent = summary.doneCount;

  const soonest = items.find(i => !i.hidden && !i.done && i.dueAt !== null);
  const spotlightBtn = $("#urgent-spotlight");
  const isOverdueSpotlight = soonest?.urgency === "overdue";
  spotlightBtn.classList.toggle("is-overdue", isOverdueSpotlight);
  spotlightBtn.dataset.targetFilter = soonest && (soonest.urgency === "overdue" || soonest.urgency === "urgent") ? "urgent" : "pending";
  $("#spotlight-eyebrow").textContent = isOverdueSpotlight ? tr("pulse.spotlightOverdueEyebrow") : tr("pulse.spotlightEyebrow");
  $("#spotlight-text").textContent = soonest
    ? `${soonest.courseDisplay || tr("common.custom")} · ${soonest.title} (${soonest.countdownText})`
    : tr("pulse.spotlightEmpty");

  $("#ass-toolbar").hidden = items.length === 0;

  const filtersWrap = $("#ass-status-filters");
  filtersWrap.replaceChildren();
  const statusTabs = [
    ["pending", tr("ass.filterPending", { n: summary.pendingCount })],
    ["urgent", tr("ass.filterUrgent", { n: summary.overdueCount + summary.urgentCount })],
    ["all", tr("ass.filterAll", { n: summary.totalVisible })],
    ["done", tr("ass.filterDone", { n: summary.doneCount })],
    ["hidden", tr("ass.filterHidden", { n: summary.hiddenCount })]
  ];
  for (const [key, label] of statusTabs) {
    filtersWrap.append(
      action(label, () => { assStatusFilter = key; renderAssignments(); }, `filter${assStatusFilter === key ? " active" : ""}`)
    );
  }

  const courses = courseDisplayList(store, items);
  const courseSelect = $("#ass-course-filter");
  const previousCourse = assCourseFilter;
  courseSelect.replaceChildren(new Option(tr("ass.allCourses"), "all"), ...courses.map(([code, display]) => new Option(display, code)));
  if (items.some(i => i.source === "manual" && !i.courseCode)) {
    courseSelect.append(new Option(tr("ass.customNoCourse"), "__custom__"));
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
    $("#ass-empty-title").textContent = hasAny ? tr("ass.emptyFilteredTitle") : tr("ass.emptyTitle");
    $("#ass-empty-detail").textContent = hasAny ? tr("ass.emptyFilteredDetail") : tr("ass.emptyDetail");
    $("#ass-empty-sync").hidden = hasAny && status === "ok";
  }

  const colorMap = buildCourseColorMap(store);
  for (const item of filtered) {
    const card = node("article", undefined, `assignment-card urgency-${item.urgency}${item.hidden ? " is-hidden" : ""}`);
    const main = node("div", undefined, "ass-card-main");
    const topMeta = node("div", undefined, "ass-meta-row");
    topMeta.append(createCourseBadge(item, colorMap));
    if (item.source === "manual") topMeta.append(node("span", tr("ass.tagManual"), "ass-tag manual"));
    else if (item.fromCoursePageOnly) topMeta.append(node("span", item.type || tr("ass.tagCoursePage"), "ass-tag info"));
    if (item.weight) {
      const wText = item.weight.includes("%") ? item.weight : `${item.weight}%`;
      topMeta.append(node("span", tr("ass.tagWeight", { w: wText }), "ass-tag weight"));
    }
    if (item.submitted) topMeta.append(node("span", tr("ass.tagSubmitted"), "ass-tag submitted"));
    else if (item.manualDone) topMeta.append(node("span", tr("ass.tagManualDone"), "ass-tag submitted"));

    main.append(topMeta, node("h3", item.title, "ass-title"));
    if (item.note) main.append(node("p", item.note, "ass-note"));
    if (item.submitted && item.submittedAtText) {
      main.append(node("small", tr("ass.submittedAt", { time: item.submittedAtText }), "meta-text"));
    }

    const side = node("div", undefined, "ass-card-side");
    const dueBox = node("div", undefined, "ass-due-box");
    const countdown = node("span", item.countdownText, `urgency-pill urgency-${item.urgency}`);
    countdown.dataset.assCountdownId = item.id;
    dueBox.append(countdown, node("span", tr("ass.dueLabel", { text: formatDueLabel(item) }), "ass-due-date"));

    const actions = node("div", undefined, "ass-actions");
    const submitLink = makeExternalLink(tr("ass.submitLink"), item.submitUrl, "btn-glass primary small");
    const questionLink = makeExternalLink(tr("ass.questionLink"), item.questionUrl, "btn-glass small");
    const courseLink = makeExternalLink(tr("ass.courseLink"), item.courseUrl, "text-btn");
    const manualLink = item.source === "manual" ? makeExternalLink(tr("common.openShort"), item.url, "btn-glass small") : null;
    if (submitLink) actions.append(submitLink);
    if (questionLink) actions.append(questionLink);
    if (manualLink) actions.append(manualLink);
    if (courseLink && !submitLink) actions.append(courseLink);
    if (!item.submitted) {
      actions.append(action(item.manualDone ? tr("ass.unmarkDone") : tr("ass.markDone"), async () => {
        await command("UPDATE_ASSIGNMENT_OVERRIDE", { id: item.id, done: !item.manualDone });
      }, "text-btn"));
    }
    actions.append(action(item.hidden ? tr("ass.unhide") : tr("ass.hide"), async () => {
      await command("UPDATE_ASSIGNMENT_OVERRIDE", { id: item.id, hidden: !item.hidden });
    }, "text-btn"));
    if (item.source === "manual") {
      actions.append(
        action(tr("common.edit"), () => openAssignmentDialog(item), "text-btn"),
        action(tr("common.delete"), async () => {
          if (!confirm(tr("ass.confirmDelete", { title: item.title }))) return;
          await command("DELETE_MANUAL_ASSIGNMENT", { id: item.id });
          toast(tr("ass.deletedToast"));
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

  const unreadExams = items.filter(i => !i.read && i.isExam);
  const examSpot = $("#exam-news-spotlight");
  examSpot.hidden = unreadExams.length === 0;
  if (unreadExams.length > 0) {
    $("#exam-spotlight-text").textContent = tr("pulse.examNewsSummary", { n: unreadExams.length, title: unreadExams[0].title });
  }
  $("#news-toolbar").hidden = items.length === 0;

  const filtersWrap = $("#news-type-filters");
  filtersWrap.replaceChildren();
  const tabs = [
    ["all", tr("news.filterAll", { n: summary.totalCount })],
    ["exam", tr("news.filterExam", { n: summary.examCount })],
    ["unread", tr("news.filterUnread", { n: summary.unreadCount })]
  ];
  for (const [key, label] of tabs) {
    filtersWrap.append(
      action(label, () => { unreadSessionKeepIds.clear(); newsTypeFilter = key; renderCourseNews(); }, `filter${newsTypeFilter === key ? " active" : ""}`)
    );
  }

  const courses = courseDisplayList(store, items);
  const courseSelect = $("#news-course-filter");
  const prevCourse = newsCourseFilter;
  courseSelect.replaceChildren(new Option(tr("ass.allCourses"), "all"), ...courses.map(([code, display]) => new Option(display, code)));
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
    $("#news-empty-title").textContent = hasAny ? tr("news.emptyFilteredTitle") : tr("news.emptyTitle");
    $("#news-empty-detail").textContent = hasAny ? tr("news.emptyFilteredDetail") : tr("news.emptyDetail");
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
    if (!item.read) metaRow.append(node("span", tr("news.tagUnread"), "news-tag unread"));
    for (const tag of item.tags || []) {
      const labelKey = `news.tag.${tag.type}`;
      const localized = tr(labelKey);
      metaRow.append(node("span", localized === labelKey ? tag.label : localized, `news-tag ${tag.type}`));
    }
    head.append(metaRow, node("span", item.publishedText || tr("common.unknownDate"), "news-date"));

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
      card.append(node("div", item.bodyText || tr("news.noBody"), "news-body-full"));
      if (item.author) {
        card.append(node("small", tr("news.author", { author: item.author }), "meta-text"));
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

    const expandBtn = node("button", isExpanded ? tr("news.collapse") : tr("news.expand"), "btn-glass small");
    expandBtn.type = "button";
    expandBtn.addEventListener("click", toggleExpand);
    leftActions.append(expandBtn);

    if (item.attachments?.length && !isExpanded) {
      leftActions.append(node("span", tr("news.attachments", { n: item.attachments.length }), "meta-text"));
    }

    const originLink = makeExternalLink(tr("news.viewOriginal"), item.url || item.courseUrl, "text-btn");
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
      node("strong", rec.date || tr("common.unknownDate")),
      node("span", rec.eventName || (rec.category === "lecture" ? "Lecture" : "Tutorial"), "ass-tag"),
      node("span", rec.group || "", "meta-text")
    );
    if (rec.source === "iattend") left.append(node("span", "iAttend", "ass-tag info"));
    const rightText = [rec.time, rec.submittedAt ? tr("att.recordAt", { time: rec.submittedAt }) : ""].filter(Boolean).join(" · ");
    row.append(left, node("span", rightText || tr("att.presentFallback"), "att-record-time"));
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
  const sc = stateClassMap[p.planState] || "is-tracking";
  const box = node("div", undefined, `att-plan-box ${sc}`);
  const head = node("div", undefined, "att-plan-head");
  const left = node("div", undefined, "att-meta-row");
  left.append(
    node("strong", tr("plan.targetLabel", { p: p.targetPercent })),
    node("span", tr(`plan.state.${p.planState}`), `att-plan-badge ${sc}`)
  );
  head.append(left);
  if (p.totalSessions !== null) {
    head.append(node("span", tr("plan.needOfTotal", {
      req: p.requiredSessions,
      total: p.totalSessions,
      manual: p.totalSource === "manual" ? tr("plan.manualSuffix") : ""
    }), "meta-text mono"));
  }
  box.append(head);

  const metrics = node("div", undefined, "att-plan-metrics");
  if (p.planState === "needs_total") {
    metrics.append(node("span", tr("plan.needsTotalText")));
  } else if (p.knownElapsed) {
    if (p.impossible) {
      metrics.append(node("span", tr("plan.impossibleText", { over: Math.abs(p.remainingMissAllowance), max: p.maxAllowedMisses, rate: p.maxPossibleRate })));
    } else if (p.achieved) {
      metrics.append(node("span", tr("plan.achievedText", { req: p.requiredSessions, rem: Math.max(0, p.remainingMissAllowance), max: p.maxAllowedMisses })));
    } else {
      metrics.append(node("span", tr("plan.remainingMiss", { rem: p.remainingMissAllowance, max: p.maxAllowedMisses })));
      if (p.neededMoreSessions > 0) metrics.append(node("span", tr("plan.needMore", { n: p.neededMoreSessions })));
    }
  } else {
    metrics.append(node("span", tr("plan.maxMissOnly", { max: p.maxAllowedMisses })));
    if (!p.achieved && p.neededMoreSessions > 0) metrics.append(node("span", tr("plan.needMore", { n: p.neededMoreSessions })));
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
    preview.textContent = tr("target.previewInvalidPct");
    return;
  }
  const rawTotal = $("#att-target-total-override").value.trim();
  let totalOverride = null;
  if (rawTotal !== "") {
    const parsed = Number(rawTotal);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 200) {
      preview.textContent = tr("target.previewInvalidTotal");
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
    preview.textContent = tr("target.previewUnavailable");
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
    preview.textContent = tr("target.previewNeedsTotal", { p: plan.targetPercent });
    return;
  }
  if (!plan.knownElapsed) {
    const suffix = plan.achieved
      ? tr("target.previewAchievedSuffix")
      : tr("target.previewNeedSuffix", { a: targetDialogItem.attendedCount, n: plan.neededMoreSessions });
    preview.textContent = tr("target.previewNoElapsed", { total: plan.totalSessions, p: plan.targetPercent, req: plan.requiredSessions, max: plan.maxAllowedMisses, suffix });
    return;
  }
  if (plan.impossible) {
    preview.textContent = tr("target.previewImpossible", {
      total: plan.totalSessions,
      req: plan.requiredSessions,
      max: plan.maxAllowedMisses,
      over: Math.abs(plan.remainingMissAllowance),
      rate: plan.maxPossibleRate
    });
    return;
  }
  const statusText = plan.achieved ? tr("target.previewDoneNow") : tr("target.previewMoreNow", { n: plan.neededMoreSessions });
  preview.textContent = tr("target.previewActive", {
    total: plan.totalSessions,
    req: plan.requiredSessions,
    max: plan.maxAllowedMisses,
    status: statusText,
    rem: plan.remainingMissAllowance
  });
}

function openTargetDialog(item) {
  targetDialogItem = item;
  $("#att-target-form").reset();
  $("#att-target-title").textContent = item.target ? tr("target.titleEdit") : tr("target.titleNew");
  $("#att-target-clear-btn").hidden = !item.target;
  const store = data.assignments || emptyAssignmentsStore();
  const colorMap = buildCourseColorMap({
    ...store,
    courses: [...(store.courses || []), { courseCode: item.courseCode, displayCode: item.courseDisplay }]
  });
  $("#att-target-course-label").replaceChildren(
    createCourseBadge(item, colorMap),
    node("span", tr("target.summaryMeta", {
      a: item.attendedCount,
      elapsed: item.schedule.hasScheduleDates ? tr("target.summaryElapsed", { e: item.schedule.elapsed }) : ""
    }), "meta-text")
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
    ? tr("target.hintAuto", { n: item.schedule.totalPlanned })
    : tr("target.hintManual");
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
    timeZone: data.schedule.settings.timeZone || "Asia/Hong_Kong",
    lang: currentLang
  });
  const list = $("#att-pick-folder-list");
  list.replaceChildren();
  if (!view.folders.length) {
    list.append(node("div", tr("archive.pickEmpty"), "att-pick-empty"));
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
    label.append(left, node("span", tr("archive.folderCountUnit", { n: folder.courseCount }), "pill-count"));
    list.append(label);
  }
  $("#att-pick-confirm-btn").disabled = !archivePickSelectedFolderId;
}

function openArchivePickDialog(item) {
  archivePickTarget = item;
  archivePickSelectedFolderId = item.folderId || "";
  $("#att-pick-new-folder-name").value = "";
  $("#att-pick-title").textContent = item.folderId ? tr("archive.pickTitleMove") : tr("archive.pickTitleNew");
  $("#att-pick-unarchive-btn").hidden = !item.folderId;

  const store = data.assignments || emptyAssignmentsStore();
  const colorMap = buildCourseColorMap({
    ...store,
    courses: [...(store.courses || []), { courseCode: item.courseCode, displayCode: item.courseDisplay }]
  });
  $("#att-pick-course-label").replaceChildren(
    createCourseBadge(item, colorMap),
    node("span", `${item.termCode ? `${tr("att.term", { term: item.termCode })} · ` : ""}${tr("att.attendedCount", { n: item.attendedCount })}`, "meta-text")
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
  tabsWrap.append(action(tr("archive.tabAll", { n: archivedItems.length }), () => { archiveDrawerTab = "all"; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === "all" ? " active" : ""}`));
  for (const folder of folders) {
    tabsWrap.append(action(`${folder.name} ${folder.courseCount}`, () => { archiveDrawerTab = folder.id; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === folder.id ? " active" : ""}`));
  }
  tabsWrap.append(action(tr("archive.tabDeleted", { n: deletedItems.length }), () => { archiveDrawerTab = "deleted"; renderArchiveDrawer(view); }, `filter${archiveDrawerTab === "deleted" ? " active" : ""}`));

  const activeFolder = folders.find(f => f.id === archiveDrawerTab) || null;
  $("#att-folder-manage-bar").hidden = !activeFolder;
  if (activeFolder) {
    $("#att-folder-manage-name").textContent = tr("archive.folderCountLabel", { name: activeFolder.name, n: activeFolder.courseCount });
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
      $("#att-archive-empty-title").textContent = tr("archive.emptyDeletedTitle");
      $("#att-archive-empty-detail").textContent = tr("archive.emptyDeletedDetail");
    } else if (activeFolder) {
      $("#att-archive-empty-title").textContent = tr("archive.emptyFolderTitle", { name: activeFolder.name });
      $("#att-archive-empty-detail").textContent = tr("archive.emptyFolderDetail");
    } else {
      $("#att-archive-empty-title").textContent = tr("archive.emptyTitle");
      $("#att-archive-empty-detail").textContent = tr("archive.emptyDetail");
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
    if (item.termCode) metaRow.append(node("span", tr("att.term", { term: item.termCode }), "ass-tag"));
    if (!isDeletedView && item.folderName) metaRow.append(node("span", item.folderName, "ass-tag info"));
    const scoreBox = node("div", undefined, "att-score-box");
    scoreBox.append(node("span", tr("att.attendedCount", { n: item.attendedCount }), "att-fraction"));
    head.append(metaRow, scoreBox);
    card.append(head);

    const breakdown = node("div", undefined, "att-breakdown-row");
    breakdown.append(
      node("span", tr("att.lecCount", { n: item.lectureAttended }), "att-chip"),
      node("span", tr("att.tutCount", { n: item.tutorialAttended }), "att-chip")
    );
    if (item.source === "snapshot") breakdown.append(node("span", tr("att.sourceSnapshot"), "meta-text"));
    card.append(breakdown);

    const isExpanded = expandedArchiveKeys.has(item.key);
    if (isExpanded && item.records.length > 0) {
      card.append(buildAttendanceRecordListEl(item.records));
    }

    const actions = node("div", undefined, "att-card-actions");
    const leftActions = node("div", undefined, "news-actions-left");
    const rightActions = node("div", undefined, "news-actions-right");
    if (item.records.length > 0) {
      const expandBtn = node("button", isExpanded ? tr("att.collapseRecords") : tr("att.recordsShort", { n: item.records.length }), "btn-glass small");
      expandBtn.type = "button";
      expandBtn.addEventListener("click", () => {
        if (expandedArchiveKeys.has(item.key)) expandedArchiveKeys.delete(item.key);
        else expandedArchiveKeys.add(item.key);
        renderArchiveDrawer(view);
      });
      leftActions.append(expandBtn);
    }

    if (isDeletedView) {
      rightActions.append(action(tr("archive.restoreBtn"), async () => {
        const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "restore_course", courseKey: item.key });
        data.assignments = res.store;
        renderAttendanceProgress();
        toast(tr("archive.restoredToast", { course: item.courseDisplay }));
      }, "btn-glass primary small"));
    } else {
      rightActions.append(
        action(tr("archive.moveBtn"), () => openArchivePickDialog(item), "btn-glass small"),
        action(tr("archive.unarchiveBtn"), async () => {
          const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "unarchive_course", courseKey: item.key });
          data.assignments = res.store;
          renderAttendanceProgress();
          toast(tr("archive.unarchivedToast", { course: item.courseDisplay }));
        }, "text-btn"),
        action(tr("common.delete"), async () => {
          if (!confirm(tr("archive.confirmDeleteArchived", { course: item.courseDisplay }))) return;
          const res = await send("MANAGE_ATTENDANCE_ARCHIVE", {
            action: "delete_course",
            courseKey: item.key,
            snapshot: snapshotFromAttendanceItem(item)
          });
          data.assignments = res.store;
          renderAttendanceProgress();
          toast(tr("archive.deletedArchivedToast", { course: item.courseDisplay }));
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
    timeZone: data.schedule.settings.timeZone || "Asia/Hong_Kong",
    lang: currentLang
  });
  const { items, summary, archiveSummary } = view;

  $("#att-archive-count").textContent = String(archiveSummary.archivedCount);
  const badge = $("#att-tab-badge");
  const alertVal = summary.missedCount > 0 ? summary.missedCount : summary.atRiskTargetCount;
  badge.textContent = alertVal > 99 ? "99+" : String(alertVal);
  badge.classList.toggle("is-warn", alertVal > 0);
  badge.title = summary.missedCount > 0
    ? tr("att.badgeMissedTitle", { n: summary.missedCount })
    : summary.atRiskTargetCount > 0
      ? tr("att.badgeRiskTitle", { n: summary.atRiskTargetCount })
      : "";
  badge.hidden = alertVal === 0;
  $("#att-toolbar").hidden = items.length === 0;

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
    ["all", tr("att.filterAll", { n: items.length })],
    ["active", tr("att.filterActive", { n: activeCount })],
    ["missed", tr("att.filterMissed", { n: missedCourseCount })],
    ["ole_only", tr("att.filterOleOnly", { n: oleOnlyCount })]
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
    $("#att-empty-title").textContent = hasAny ? tr("att.emptyFilteredTitle") : tr("att.emptyTitle");
    $("#att-empty-detail").textContent = hasAny ? tr("att.emptyFilteredDetail") : tr("att.emptyDetail");
    $("#att-empty-sync").hidden = hasAny && store.lastSyncStatus === "ok";
  }

  const colorMap = buildCourseColorMap({
    ...store,
    courses: [
      ...(store.courses || []),
      ...items.map(i => ({ courseCode: i.courseCode, displayCode: i.courseDisplay }))
    ]
  });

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
    if (item.termCode) metaRow.append(node("span", tr("att.term", { term: item.termCode }), "ass-tag"));
    else if (item.source === "schedule") metaRow.append(node("span", tr("att.sourceSchedule"), "ass-tag info"));

    const scoreBox = node("div", undefined, "att-score-box");
    const fractionText = item.schedule.hasScheduleDates && item.schedule.elapsed > 0
      ? tr("att.fractionActive", { a: item.attendedCount, e: item.schedule.elapsed })
      : item.status === "upcoming"
        ? tr("att.fractionUpcoming", { n: item.schedule.totalPlanned })
        : tr("att.fractionCount", { n: item.attendedCount });
    scoreBox.append(node("span", fractionText, "att-fraction"));
    const statusLabel = tr(`att.status.${item.status}`);
    const pillText = item.rate !== null ? `${item.rate}% · ${statusLabel}` : statusLabel;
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
        tick.title = tr("att.targetTickTitle", { p: item.target.targetPercent });
        track.append(tick);
      }
      card.append(track);
    }

    const planBox = buildAttendancePlanBoxEl(item);
    if (planBox) card.append(planBox);

    const breakdown = node("div", undefined, "att-breakdown-row");
    if (item.schedule.hasScheduleDates && item.schedule.elapsed > 0) {
      breakdown.append(
        node("span", tr("att.lecRatio", { a: item.lectureAttended, e: item.schedule.lectureElapsed }), "att-chip"),
        node("span", tr("att.tutRatio", { a: item.tutorialAttended, e: item.schedule.tutorialElapsed }), "att-chip")
      );
      if (item.schedule.totalPlanned !== null) {
        breakdown.append(node("span", tr("att.termProgress", { e: item.schedule.elapsed, t: item.schedule.totalPlanned }), "att-chip"));
      }
    } else if (item.status === "upcoming") {
      if (item.schedule.lecturePlanned !== null) breakdown.append(node("span", tr("att.lecTotal", { n: item.schedule.lecturePlanned }), "att-chip"));
      if (item.schedule.tutorialPlanned !== null) breakdown.append(node("span", tr("att.tutTotal", { n: item.schedule.tutorialPlanned }), "att-chip"));
      if (item.schedule.firstDate) breakdown.append(node("span", tr("att.startsOn", { date: item.schedule.firstDate }), "att-chip"));
    } else {
      breakdown.append(
        node("span", tr("att.lecCount", { n: item.lectureAttended }), "att-chip"),
        node("span", tr("att.tutCount", { n: item.tutorialAttended }), "att-chip")
      );
      if (!item.schedule.hasSchedule) {
        breakdown.append(node("span", tr("att.unmatchedSchedule"), "meta-text"));
      }
    }
    card.append(breakdown);

    if (item.missedSessions.length > 0) {
      const preview = item.missedSessions.slice(0, 4).map(s => `${s.date} ${s.category === "lecture" ? "Lecture" : "Tutorial/Lab"}`).join(currentLang === "en" ? ", " : "、");
      const more = item.missedSessions.length > 4
        ? tr("att.missedMore", { n: item.missedSessions.length - 4, total: item.missedSessions.length })
        : "";
      card.append(node("div", tr("att.missedSummary", { n: item.missedSessions.length, preview, more }), "att-missed-box"));
    }

    const isExpanded = expandedAttendanceKeys.has(item.key);
    if (isExpanded && item.records.length > 0) {
      card.append(buildAttendanceRecordListEl(item.records));
    }

    const actions = node("div", undefined, "att-card-actions");
    const leftActions = node("div", undefined, "news-actions-left");
    const rightActions = node("div", undefined, "news-actions-right");
    if (item.records.length > 0) {
      const expandBtn = node("button", isExpanded ? tr("att.collapseRecords") : tr("att.expandRecords", { n: item.records.length }), "btn-glass small");
      expandBtn.type = "button";
      expandBtn.addEventListener("click", () => {
        if (expandedAttendanceKeys.has(item.key)) expandedAttendanceKeys.delete(item.key);
        else expandedAttendanceKeys.add(item.key);
        renderAttendanceProgress();
      });
      leftActions.append(expandBtn);
    } else if (item.status === "upcoming") {
      leftActions.append(node("span", tr("att.upcomingNote"), "meta-text"));
    }
    const progressLink = makeExternalLink(tr("att.openProgress"), item.progressUrl || item.courseUrl, "text-btn");
    if (progressLink) rightActions.append(progressLink);
    rightActions.append(
      action(item.target ? tr("att.targetBtn", { p: item.target.targetPercent }) : tr("att.setTarget"), () => openTargetDialog(item), "btn-glass small"),
      action(tr("att.archive"), () => openArchivePickDialog(item), "btn-glass small"),
      action(tr("common.delete"), async () => {
        if (!confirm(tr("att.confirmDeleteCourse", { course: item.courseDisplay }))) return;
        const res = await send("MANAGE_ATTENDANCE_ARCHIVE", {
          action: "delete_course",
          courseKey: item.key,
          snapshot: snapshotFromAttendanceItem(item)
        });
        data.assignments = res.store;
        renderAttendanceProgress();
        toast(tr("att.deletedCourseToast"));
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
  $("#class-reminder-label").textContent = s.classReminderEnabled ? tr("hero.reminderOn") : tr("hero.reminderOff");
  $("#class-reminder-hint").textContent = s.classReminderEnabled
    ? tr("hero.reminderHintOn", { min: s.classReminderLeadMinutes })
    : tr("hero.reminderHintOff");
  if (!settingsDirty) {
    $("#time-zone").value = s.timeZone;
    $("#class-reminder-lead").value = s.classReminderLeadMinutes;
    $("#class-reminder-setting").checked = Boolean(s.classReminderEnabled);
  }
}

function refreshCountdowns() {
  const nodes = document.querySelectorAll("[data-ass-countdown-id]");
  if (!nodes.length) return;
  const { items } = buildAssignmentViewList(data.assignments || emptyAssignmentsStore(), Date.now(), currentLang);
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
  $("#course-dialog-title").textContent = course ? tr("courseDialog.titleEdit") : tr("courseDialog.titleNew");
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
  $("#assignment-dialog-title").textContent = item ? tr("assDialog.titleEdit") : tr("assDialog.titleNew");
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
    renderAssignments();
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
    if (store.lastSyncStatus === "ok") toast(store.lastSyncMessage || tr("sync.doneToast"));
    else if (store.lastSyncStatus === "auth_required") toast(store.lastSyncMessage || tr("sync.loginToast"), true);
    else toast(store.lastSyncMessage || tr("sync.retryToast"), true);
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
renderWeekdayInputs([]);

// Event bindings
document.querySelectorAll("#lang-switcher .lang-btn").forEach(btn => {
  btn.addEventListener("click", () => setLanguage(btn.dataset.lang));
});
$("#open-settings-btn").addEventListener("click", () => openDrawer("settings"));
$("#drawer-backdrop").addEventListener("click", closeDrawers);
document.querySelectorAll(".close-drawer").forEach(btn => btn.addEventListener("click", closeDrawers));
document.querySelectorAll(".close-dialog").forEach(btn => btn.addEventListener("click", () => btn.closest("dialog").close()));
document.querySelectorAll("dialog.glass-dialog").forEach(dialog => {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    if (event.clientX === 0 && event.clientY === 0) return;
    const rect = dialog.getBoundingClientRect();
    const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
    if (!inside) dialog.close();
  });
});
function jumpToAssignmentsFilter(filterKey) {
  assStatusFilter = filterKey;
  setWorkspaceTab("assignments");
  renderAssignments();
  const panel = $("#assignments-panel");
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  panel.classList.add("highlight-flash");
  setTimeout(() => panel.classList.remove("highlight-flash"), 1400);
}
$("#kpi-btn-pending").addEventListener("click", () => jumpToAssignmentsFilter("pending"));
$("#kpi-btn-urgent").addEventListener("click", () => jumpToAssignmentsFilter("urgent"));
$("#kpi-btn-overdue").addEventListener("click", () => jumpToAssignmentsFilter("urgent"));
$("#kpi-btn-done").addEventListener("click", () => jumpToAssignmentsFilter("done"));
$("#urgent-spotlight").addEventListener("click", () => {
  jumpToAssignmentsFilter($("#urgent-spotlight").dataset.targetFilter || "pending");
});
$("#exam-news-spotlight").addEventListener("click", () => {
  newsTypeFilter = "exam";
  newsCourseFilter = "all";
  newsSearchQuery = "";
  $("#news-search").value = "";
  setWorkspaceTab("news");
  const panel = $("#assignments-panel");
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  panel.classList.add("highlight-flash");
  setTimeout(() => panel.classList.remove("highlight-flash"), 1400);
});
function openPsImportDialog() {
  renderPsPreview([], "");
  $("#ps-import-mode").value = "merge";
  $("#ps-import-dialog").showModal();
  void runPsScheduleFetch().catch(error => setPsImportStatus("error", error.message || String(error)));
}
$("#hero-import-schedule").addEventListener("click", openPsImportDialog);
$("#hero-add-course").addEventListener("click", () => openCourseDialog());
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
  toast(cfg.settings.classReminderEnabled ? tr("hero.reminderOnToast") : tr("hero.reminderOffToast"));
}));
$("#ole-recheck").addEventListener("click", guarded(triggerOleCheck));
$("#add-course").addEventListener("click", () => openCourseDialog());
$("#clear-courses-btn").addEventListener("click", guarded(async () => {
  if (!data.schedule.courses.length) return;
  if (!confirm(tr("sched.confirmClear", { n: data.schedule.courses.length }))) return;
  const cfg = structuredClone(data.schedule);
  cfg.courses = [];
  await saveSchedule(cfg);
  toast(tr("sched.clearedToast"));
}));
$("#course-delete-btn").addEventListener("click", guarded(async () => {
  if (!editCourseId) return;
  const target = data.schedule.courses.find(c => c.id === editCourseId);
  if (!target) { $("#course-dialog").close(); return; }
  if (!confirm(tr("sched.confirmDeleteCourse", { name: target.name }))) return;
  const cfg = structuredClone(data.schedule);
  cfg.courses = cfg.courses.filter(c => c.id !== editCourseId);
  await saveSchedule(cfg);
  $("#course-dialog").close();
  toast(tr("sched.deletedCourseToast"));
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
  btn.textContent = count ? tr("ps.confirmBtnCount", { n: count }) : tr("ps.confirmBtn");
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
  $("#ps-term-label").textContent = psTermTitle ? tr("ps.termSummary", { term: psTermTitle, n: psParsedItems.length }) : tr("ps.parsedSummary", { n: psParsedItems.length });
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
      titleLine.append(node("span", tr("ps.tagNew"), "ps-preview-tag is-new"));
    } else {
      const existing = findExistingScheduleMatch(currentList, item);
      if (!existing) {
        titleLine.append(node("span", tr("ps.tagNew"), "ps-preview-tag is-new"));
      } else {
        const diff = needsScheduleBackfill(existing, item);
        if (diff.any) {
          titleLine.append(node("span", diff.endTime ? tr("ps.tagUpdateTime") : tr("ps.tagUpdateMeta"), "ps-preview-tag is-update"));
        } else {
          titleLine.append(node("span", tr("ps.tagSame"), "ps-preview-tag is-same"));
        }
      }
    }

    const meta = node("div", undefined, "ps-preview-meta");
    const dayLabels = weekdays();
    const dayStr = item.days.map(d => dayLabels[d]).join(" / ");
    const timeStr = item.endTime ? `${item.time} – ${item.endTime}` : item.time;
    meta.append(node("span", `${dayStr} ${timeStr}`, "ps-preview-time"));
    if (item.room) meta.append(node("span", tr("ps.roomPrefix", { room: item.room })));
    if (item.startDate || item.endDate) meta.append(node("span", `${item.startDate || tr("common.unlimited")} ~ ${item.endDate || tr("common.unlimited")}`));
    if (item.segmentCount > 1) meta.append(node("span", tr("ps.mergedSegs", { n: item.segmentCount })));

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
  setPsImportStatus("idle", tr("ps.statusFetching"));
  try {
    const result = await send("FETCH_PS_SCHEDULE");
    if (result.status === "ok" && result.items?.length) {
      psAwaitingReturnFetch = false;
      const sourceText = result.source === "tab" ? tr("ps.sourceTab") : tr("ps.sourceFetch");
      const termText = result.termTitle ? ` (${result.termTitle})` : "";
      setPsImportStatus("ok", tr("ps.fetchOk", { source: sourceText, term: termText, n: result.items.length }));
      renderPsPreview(result.items, result.termTitle);
    } else if (result.status === "ok") {
      psAwaitingReturnFetch = false;
      setPsImportStatus("warn", tr("ps.fetchEmpty"));
      renderPsPreview([], result.termTitle);
    } else if (["auth_required", "term_select", "weekly_view"].includes(result.status)) {
      setPsImportStatus("warn", result.message || tr("ps.fetchHintFallback"));
      renderPsPreview([], "");
    } else {
      setPsImportStatus("error", result.message || tr("ps.fetchFailed"));
      renderPsPreview([], "");
    }
  } finally {
    psFetching = false;
    $("#ps-fetch-btn").disabled = false;
  }
}
$("#import-ps-schedule-btn").addEventListener("click", openPsImportDialog);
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
  if (file.size > 8 * 1024 * 1024) throw new Error(tr("ps.htmlTooLarge"));
  const parsed = parsePeopleSoftScheduleHtml(await file.text());
  if (parsed.kind !== "list") {
    const msg = parsed.kind === "weekly" ? tr("ps.htmlWeekly") : tr("ps.htmlUnknown");
    setPsImportStatus("warn", msg);
    renderPsPreview([], "");
    return;
  }
  setPsImportStatus("ok", tr("ps.htmlOk", { n: parsed.items.length, term: parsed.termTitle ? ` (${parsed.termTitle})` : "" }));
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
  if (!selected.length) throw new Error(tr("ps.selectOneErr"));
  const mode = $("#ps-import-mode").value;
  if (mode === "replace" && data.schedule.courses.length && !confirm(tr("ps.confirmReplace", { sel: selected.length, cur: data.schedule.courses.length }))) {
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
    toast(tr("ps.importUpdatedOnly", { u: updated, skipPart: skipped ? tr("ps.importSkipMore", { s: skipped }) : "" }));
  } else if (added === 0 && updated === 0) {
    toast(tr("ps.importAllSame", { s: skipped }));
  } else {
    toast(tr("ps.importMixed", {
      a: added,
      uPart: updated ? tr("ps.importUPart", { u: updated }) : "",
      sPart: skipped ? tr("ps.importSPart", { s: skipped }) : ""
    }));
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
  toast(editCourseId ? tr("sched.updatedToast") : tr("sched.addedToast"));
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
  toast(tr("settings.savedToast"));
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
  if (!name) throw new Error(tr("archive.enterFolderNameErr"));
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "create_folder", name });
  input.value = "";
  archiveDrawerTab = res.folder.id;
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(tr("archive.createdToast", { name: res.folder.name }));
});
$("#att-drawer-create-folder-btn").addEventListener("click", createDrawerFolder);
$("#att-drawer-new-folder-name").addEventListener("keydown", event => {
  if (event.key === "Enter") { event.preventDefault(); void createDrawerFolder(event); }
});
$("#att-rename-folder-btn").addEventListener("click", guarded(async () => {
  const folder = (data.assignments?.attendanceArchive?.folders || []).find(f => f.id === archiveDrawerTab);
  if (!folder) return;
  const nextName = prompt(tr("archive.renamePrompt"), folder.name);
  if (nextName === null) return;
  const trimmed = nextName.trim();
  if (!trimmed || trimmed === folder.name) return;
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "rename_folder", folderId: folder.id, name: trimmed });
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(tr("archive.renamedToast", { name: res.folder.name }));
}));
$("#att-delete-folder-btn").addEventListener("click", guarded(async () => {
  const folder = (data.assignments?.attendanceArchive?.folders || []).find(f => f.id === archiveDrawerTab);
  if (!folder) return;
  if (!confirm(tr("archive.confirmDeleteFolder", { name: folder.name }))) return;
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "delete_folder", folderId: folder.id });
  archiveDrawerTab = "all";
  data.assignments = res.store;
  renderAttendanceProgress();
  toast(tr("archive.deletedFolderToast", { name: folder.name }));
}));
const createPickFolder = guarded(async () => {
  const input = $("#att-pick-new-folder-name");
  const name = input.value.trim();
  if (!name) throw new Error(tr("archive.enterFolderNameErr"));
  const res = await send("MANAGE_ATTENDANCE_ARCHIVE", { action: "create_folder", name });
  input.value = "";
  archivePickSelectedFolderId = res.folder.id;
  data.assignments = res.store;
  renderAttendanceProgress();
  renderArchivePickList();
  toast(tr("archive.createdToast", { name: res.folder.name }));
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
  toast(tr("archive.unarchivedToast", { course: target.courseDisplay }));
}));
$("#att-archive-pick-form").addEventListener("submit", guarded(async event => {
  event.preventDefault();
  if (!archivePickTarget) return;
  if (!archivePickSelectedFolderId) throw new Error(tr("archive.selectFolderErr"));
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
  toast(tr("archive.archivedToast", { name: folder?.name || tr("archive.defaultFolderName") }));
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
  toast(tr("target.clearedToast", { course: target.courseDisplay }));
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
  toast(tr("target.savedToast", { course: target.courseDisplay, p: pct }));
}));
$("#news-empty-sync").addEventListener("click", guarded(triggerAssignmentSync));
$("#news-course-filter").addEventListener("change", event => { newsCourseFilter = event.currentTarget.value; renderCourseNews(); });
$("#news-search").addEventListener("input", event => { newsSearchQuery = event.currentTarget.value; renderCourseNews(); });
$("#news-mark-all-read-btn").addEventListener("click", guarded(async () => {
  const updated = await send("MARK_NEWS_READ", { all: true });
  unreadSessionKeepIds.clear();
  data.assignments = updated;
  renderCourseNews();
  toast(tr("news.allReadToast"));
}));
$("#ass-sync-btn").addEventListener("click", guarded(triggerAssignmentSync));
$("#ass-empty-sync").addEventListener("click", guarded(triggerAssignmentSync));
$("#ass-add-btn").addEventListener("click", () => openAssignmentDialog());
$("#ass-empty-add").addEventListener("click", () => openAssignmentDialog());
$("#ass-settings-btn").addEventListener("click", openAssignmentSettings);
$("#ass-test-notify-btn").addEventListener("click", guarded(async () => {
  await send("TEST_NOTIFICATION");
  toast(tr("pulse.testSentToast"));
}));
$("#ass-dialog-test-notify").addEventListener("click", guarded(async () => {
  await send("TEST_NOTIFICATION");
  toast(tr("pulse.testSentToast"));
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
  toast(editAssignmentId ? tr("ass.updatedToast") : tr("ass.addedToast"));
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
  toast(tr("assSettings.savedToast"));
}));

$("#shortcut-url").value = currentDashboardUrl() || tr("shortcut.urlFallback");
$("#copy-dashboard-url").addEventListener("click", guarded(async () => {
  const url = currentDashboardUrl();
  if (!url) throw new Error(tr("shortcut.needExtensionErr"));
  await copyText(url);
  toast(tr("shortcut.copiedUrlToast"));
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
  if (file.size > 2 * 1024 * 1024) throw new Error(tr("data.fileTooLarge"));
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { throw new Error(tr("data.badJson")); }
  const cfg = validateScheduleConfig(parsed.schedule || parsed, currentLang);
  if (!confirm(tr("data.confirmImport", { n: cfg.courses.length }))) return;
  settingsDirty = false;
  await saveSchedule(cfg, "IMPORT_SCHEDULE");
  toast(tr("data.importedToast"));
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
      if (data.oleSession?.status === "login_required" && !checkingOle && Date.now() - lastFocusOleCheckAt >= 5000) {
        lastFocusOleCheckAt = Date.now();
        void triggerOleCheck().catch(() => {});
      }
    })
    .catch(e => toast(e.message, true));
});
setLanguage(currentLang, false);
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
