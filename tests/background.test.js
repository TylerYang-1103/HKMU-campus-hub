import test from "node:test";
import assert from "node:assert/strict";
import { emptyScheduleConfig } from "../schedule.js";
import { zonedParts } from "../time.js";

const local = {};
const session = {};
const alarms = new Map();
const tabs = new Map();
const notifications = [];
const clearedNotifications = [];
let fetchHandler = async () => { throw new Error("fetch handler not set"); };

function event() { return { listeners: [], addListener(fn) { this.listeners.push(fn); } }; }
function storage(target) {
  return {
    async get(keys) {
      return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(k => k in target).map(k => [k, structuredClone(target[k])]));
    },
    async set(value) { Object.assign(target, structuredClone(value)); }
  };
}

globalThis.fetch = (url, options) => fetchHandler(String(url), options);
globalThis.chrome = {
  storage: { local: storage(local), session: storage(session) },
  runtime: { getURL: p => `chrome-extension://test/${p}`, onInstalled: event(), onStartup: event(), onMessage: event() },
  action: { onClicked: event() },
  windows: { async update() {} },
  alarms: {
    onAlarm: event(),
    async create(name, value) { alarms.set(name, value); },
    async clear(name) { alarms.delete(name); },
    async get(name) { return alarms.get(name); }
  },
  tabs: {
    async create(props) { const tab = { id: tabs.size + 1, windowId: 1, ...props }; tabs.set(tab.id, tab); return tab; },
    async update(id, props) { Object.assign(tabs.get(id), props); return tabs.get(id); },
    async query(filter = {}) {
      const list = [...tabs.values()];
      if (!filter.url) return list;
      const patterns = Array.isArray(filter.url) ? filter.url : [filter.url];
      return list.filter(t => patterns.some(pat => pat.endsWith("*") ? String(t.url || "").startsWith(pat.slice(0, -1)) : t.url === pat));
    }
  },
  notifications: {
    onClicked: event(),
    async create(id, options) { notifications.push({ id, options }); return id; },
    async clear(id) { clearedNotifications.push(id); return true; }
  }
};

await import("../background.js");

function message(type, values = {}, url = "chrome-extension://test/dashboard.html") {
  return new Promise(resolve => chrome.runtime.onMessage.listeners[0]({ type, ...values }, { url }, resolve));
}
function responseOf(body, { ok = true, status = 200, url = "https://iole.hkmu.edu.hk/ok" } = {}) {
  return {
    ok,
    status,
    url,
    async text() { return typeof body === "string" ? body : JSON.stringify(body); }
  };
}

test("rejects non-dashboard senders", async () => {
  assert.equal((await message("GET_STATE", {}, "https://example.org")).ok, false);
  assert.equal((await message("SYNC_ASSIGNMENTS", {}, "https://example.org")).ok, false);
  assert.equal((await message("MARK_NEWS_READ", { all: true }, "https://example.org")).ok, false);
  assert.equal((await message("TEST_NOTIFICATION", {}, "https://example.org")).ok, false);
});

test("CHECK_OLE_SESSION and SYNC_ASSIGNMENTS work silently, cache course news, fall back to ft_main, and do not notify for news", async () => {
  notifications.length = 0;
  fetchHandler = async url => {
    if (url.includes("/UserInfo?")) return responseOf({ user_id: "s1234567" }, { url });
    if (url.includes("key=JSON_courses")) return responseOf({
      courses: [{ course_code: "COMP3500SEF", course_code_display: "COMP 3500SEF", course_name: { en: "SE" }, termcode: "2604", path: "course2604", url: "" }]
    }, { url });
    if (url.includes("key=JSON_tma_student")) return responseOf({
      assignments: [{
        coursecode: "COMP3500SEF",
        termcode: "2604",
        studentsubmitAS: "1",
        a1: { AssType: "Assign", AssTitle: "A1", AssOnlineSubmission: "1", duedate: "20/10/2026<br>23:59", tmalink: "AssignmentAnswer?OpenForm&ParentUNID=11111111111111111111111111111111" }
      }]
    }, { url });
    if (url.includes("JSON/CourseData?OpenAgent&type=news")) return responseOf({
      course_news: [{ subject: "Mid-term Test Scope", last_modified: "2026/10/21 16:48", cm_lock: "Y", author: "Dr. Chan", body: "<p>Chapters 1-3.</p>", attachment: [] }]
    }, { url });
    if (url.includes("/ft_main?ReadForm")) return responseOf(`<script>var DBurl="/course2604/comp3500sef.nsf/";var TMADBurl="/course2604/comp3500sef_tma.nsf/";var menu=[];var id=0;menu[id++]=new Array("question","Assign","1","","A1","30","20/10/2026","11111111111111111111111111111111","Y","N");var CourseNewsData=[["coursenews","Mid-term Test Scope","2026/10/21 16:48","33CFC1256396692748258E9700305A60","Y","","37476845"],["coursenews","Fallback Notice","2026/10/18 09:00","44CFC1256396692748258E9700305A61","Y","","37476846"]];</script>`, { url });
    return responseOf("", { ok: false, status: 404, url });
  };

  const sessionRes = await message("CHECK_OLE_SESSION");
  assert.equal(sessionRes.ok, true);
  assert.equal(sessionRes.data.status, "authenticated");

  const syncRes = await message("SYNC_ASSIGNMENTS");
  assert.equal(syncRes.ok, true);
  assert.equal(syncRes.data.lastSyncStatus, "ok");
  assert.equal(syncRes.data.oleItems.length, 1);
  assert.equal(syncRes.data.oleItems[0].weight, "30");
  assert.equal(syncRes.data.courseNews.length, 2);
  assert.equal(syncRes.data.syncStats.totalNews, 2);
  assert.equal(notifications.length, 0);

  const firstNews = syncRes.data.courseNews[0];
  assert.equal(firstNews.bodyText, "Chapters 1-3.");
  assert.equal(firstNews.url, "https://iole.hkmu.edu.hk/course2604/comp3500sef.nsf/news_viewlist/33CFC1256396692748258E9700305A60?OpenDocument");

  const markOne = await message("MARK_NEWS_READ", { ids: [firstNews.id] });
  assert.equal(markOne.ok, true);
  assert.ok(markOne.data.readNewsIds[firstNews.id]);

  const markAll = await message("MARK_NEWS_READ", { all: true });
  assert.equal(Object.keys(markAll.data.readNewsIds).length, 2);

  fetchHandler = async () => responseOf("<form action='/login'></form>", { url: "https://iole.hkmu.edu.hk/names.nsf?Login" });
  const expired = await message("SYNC_ASSIGNMENTS");
  assert.equal(expired.ok, true);
  assert.equal(expired.data.lastSyncStatus, "auth_required");
  assert.equal(expired.data.oleItems.length, 1);
  assert.equal(expired.data.courseNews.length, 2);
});

test("schedule reminders and manual DDL notifications fire once and route on click", async () => {
  notifications.length = 0;
  clearedNotifications.length = 0;

  const soon = new Date(Date.now() + 5 * 60_000);
  const p = zonedParts(soon.getTime(), "Asia/Hong_Kong");
  const day = new Date(`${p.date}T12:00:00Z`).getUTCDay();
  const cfg = emptyScheduleConfig();
  cfg.settings.classReminderEnabled = true;
  cfg.settings.classReminderLeadMinutes = 10;
  cfg.courses = [{ id: "cls-1", name: "STAT 3660SEF", room: "JCC 401", days: [day], time: p.time, url: "", startDate: "", endDate: "", enabled: true }];

  const savedCfg = await message("SAVE_SCHEDULE", { schedule: cfg, revision: 0 });
  assert.equal(savedCfg.ok, true);
  assert.ok(alarms.has("campus-hub-class-reminder"));

  chrome.alarms.onAlarm.listeners[0]({ name: "campus-hub-class-reminder" });
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(notifications.length, 1);
  const classNotifId = notifications[0].id;
  assert.ok(classNotifId.startsWith("campus-hub-class:"));

  chrome.notifications.onClicked.listeners[0](classNotifId);
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(clearedNotifications.includes(classNotifId));
  assert.ok([...tabs.values()].some(t => t.url === "chrome-extension://test/dashboard.html#schedule"));

  const testNotif = await message("TEST_NOTIFICATION");
  assert.equal(testNotif.ok, true);
  assert.ok(notifications.some(n => n.id === "campus-hub-test-notify"));

  const manual = await message("SAVE_MANUAL_ASSIGNMENT", {
    item: { title: "Peer Review", courseCode: "COMP 3500SEF", dueDate: p.date, dueTime: p.time }
  });
  assert.equal(manual.ok, true);
  const manualId = manual.data.manualItems[0].id;
  await message("UPDATE_ASSIGNMENT_OVERRIDE", { id: manualId, done: true, note: "Checked" });
  const deleted = await message("DELETE_MANUAL_ASSIGNMENT", { id: manualId });
  assert.equal(deleted.data.manualItems.length, 0);
});

test("onStartup immediately delivers missed DDL notifications without waiting for the 15-minute alarm", async () => {
  notifications.length = 0;
  local.campusHubAssignments.manualItems.push({
    id: "manual:startup-catchup",
    source: "manual",
    courseCode: "STAT 3660SEF",
    courseDisplay: "STAT 3660SEF",
    courseName: "SAS Programming",
    title: "Missed 3-Day Window Task",
    dueAt: Date.now() + 60 * 3600_000,
    dueDateText: "soon",
    hasTime: true,
    submitted: false
  });
  chrome.runtime.onStartup.listeners[0]();
  for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve));
  const sent = notifications.filter(n => n.id.includes("manual:startup-catchup"));
  assert.equal(sent.length, 1);

  chrome.runtime.onStartup.listeners[0]();
  for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(notifications.filter(n => n.id.includes("manual:startup-catchup")).length, 1);
});

test("FETCH_PS_SCHEDULE rejects non-dashboard senders, reads open tab first, falls back to fetch, and reports auth/term states", async () => {
  assert.equal((await message("FETCH_PS_SCHEDULE", {}, "https://evil.example")).ok, false);

  const listHtml = `<div id="win0divDERIVED_REGFRM1_DESCR20$0"><td class="PAGROUPDIVIDER">COMP 3130SEF - MOBILE</td><span id="STATUS$0">Enrolled</span><table id="CLASS_MTG_VW$scroll$0"><tr id="trCLASS_MTG_VW$0_row1"><a id="MTG_SECTION$0">L01</a><span id="MTG_COMP$0">FT Lecture</span><span id="MTG_SCHED$0">Thur 14:00 - 15:50</span><span id="MTG_LOC$0">JCC / D0212</span><span id="MTG_DATES$0">2027/01/14 - 2027/04/08</span></tr></table></div>`;

  fetchHandler = async () => responseOf(listHtml, { url: "https://vis90prd.hkmu.edu.hk/psc/s90prd/EMPLOYEE/PSFT_HR/c/SA_LEARNER_SERVICES.SSR_SSENRL_LIST.GBL" });
  const fetched = await message("FETCH_PS_SCHEDULE");
  assert.equal(fetched.ok, true);
  assert.equal(fetched.data.status, "ok");
  assert.equal(fetched.data.source, "fetch");
  assert.equal(fetched.data.items.length, 1);

  fetchHandler = async () => responseOf('<input id="SSR_DUMMY_RECV1$sels$0">', { url: "https://vis90prd.hkmu.edu.hk/psc/s90prd/EMPLOYEE/PSFT_HR/c/SA_LEARNER_SERVICES.SSR_SSENRL_LIST.GBL" });
  const termSel = await message("FETCH_PS_SCHEDULE");
  assert.equal(termSel.data.status, "term_select");

  fetchHandler = async () => responseOf("<html></html>", { url: "https://login.microsoftonline.com/common/oauth2" });
  const auth = await message("FETCH_PS_SCHEDULE");
  assert.equal(auth.data.status, "auth_required");

  const prevScripting = chrome.scripting;
  delete chrome.scripting;
  tabs.set(99, { id: 99, active: true, url: "https://vis90prd.hkmu.edu.hk/psc/s90prd/EMPLOYEE/PSFT_HR/c/SA_LEARNER_SERVICES.SSR_SSENRL_LIST.GBL" });
  chrome.tabs.sendMessage = async () => ({ ok: true, html: listHtml });
  const fromTab = await message("FETCH_PS_SCHEDULE");
  assert.equal(fromTab.data.status, "ok");
  assert.equal(fromTab.data.source, "tab");
  assert.equal(fromTab.data.items[0].room, "JCC / D0212");
  tabs.delete(99);

  // Multi-frame chrome.scripting.executeScript path on vip91prd portal tab
  tabs.set(100, { id: 100, active: true, url: "https://vip91prd.hkmu.edu.hk/psp/p91prd/EMPLOYEE/PSFT_HR/c/SA_LEARNER_SERVICES.SSR_SSENRL_LIST.GBL" });
  chrome.tabs.sendMessage = async () => { throw new Error("should not call sendMessage when executeScript succeeds"); };
  chrome.scripting = {
    executeScript: async ({ target }) => {
      assert.equal(target.tabId, 100);
      assert.equal(target.allFrames, true);
      return [
        { frameId: 0, result: null },
        { frameId: 12, result: { ok: true, html: listHtml } }
      ];
    }
  };
  const fromScripting = await message("FETCH_PS_SCHEDULE");
  assert.equal(fromScripting.data.status, "ok");
  assert.equal(fromScripting.data.source, "tab");
  assert.equal(fromScripting.data.items[0].time, "14:00");
  assert.equal(fromScripting.data.items[0].endTime, "15:50");
  assert.equal(fromScripting.data.items[0].room, "JCC / D0212");

  // Open tab weekly hint beats login redirect from background fetch (no false auth_required)
  fetchHandler = async () => responseOf("<html></html>", { url: "https://login.microsoftonline.com/common/oauth2" });
  chrome.scripting.executeScript = async () => [
    { frameId: 0, result: null },
    { frameId: 12, result: { ok: true, html: '<div id="WEEKLY_SCHED_HTMLAREA"></div>' } }
  ];
  const weeklyHint = await message("FETCH_PS_SCHEDULE");
  assert.equal(weeklyHint.data.status, "weekly_view");

  // sendMessage fallback when executeScript throws
  chrome.scripting.executeScript = async () => { throw new Error("cannot inject"); };
  chrome.tabs.sendMessage = async () => ({ ok: true, html: listHtml });
  const fallbackTab = await message("FETCH_PS_SCHEDULE");
  assert.equal(fallbackTab.data.status, "ok");
  assert.equal(fallbackTab.data.source, "tab");
  tabs.delete(100);
  if (prevScripting === undefined) delete chrome.scripting;
  else chrome.scripting = prevScripting;
});

test("SET_LANG persists language in GET_STATE and localizes notifications", async () => {
  notifications.length = 0;

  const setEn = await message("SET_LANG", { lang: "en" });
  assert.equal(setEn.ok, true);
  assert.equal(setEn.data.lang, "en");

  const stateEn = await message("GET_STATE");
  assert.equal(stateEn.ok, true);
  assert.equal(stateEn.data.lang, "en");

  await message("TEST_NOTIFICATION");
  assert.equal(notifications.at(-1).options.title, "Campus Hub · Test Alert");

  const setHk = await message("SET_LANG", { lang: "zh-HK" });
  assert.equal(setHk.ok, true);
  assert.equal(setHk.data.lang, "zh-HK");

  await message("TEST_NOTIFICATION");
  assert.equal(notifications.at(-1).options.title, "校園面板 · 通知測試成功");

  await message("SET_LANG", { lang: "zh-CN" });
});
