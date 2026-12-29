import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  MESSAGES,
  SUPPORTED_LANGS,
  getDateLocale,
  getWeekdayLabels,
  normalizeLang,
  t
} from "../i18n.js";
import {
  buildAssignmentViewList,
  detectNewsHighlights,
  findDueNotifications,
  validateAssignmentSettings,
  validateManualAssignment
} from "../assignments.js";
import { buildAttendanceProgressView } from "../attendance-progress.js";
import { emptyScheduleConfig, validateScheduleConfig } from "../schedule.js";

test("MESSAGES has exact key parity across zh-CN, zh-HK, and en with zero CJK in English", () => {
  assert.deepEqual(SUPPORTED_LANGS, ["zh-CN", "zh-HK", "en"]);
  const baseKeys = Object.keys(MESSAGES["zh-CN"]).sort();
  for (const lang of ["zh-HK", "en"]) {
    assert.deepEqual(Object.keys(MESSAGES[lang]).sort(), baseKeys, `key mismatch for ${lang}`);
  }
  const cjkRe = /[\u4e00-\u9fff]/;
  const badEn = Object.entries(MESSAGES.en).filter(([, val]) => cjkRe.test(val));
  assert.deepEqual(badEn, [], `unexpected CJK text in en locale: ${JSON.stringify(badEn)}`);
});

test("dashboard.html i18n attributes all exist in MESSAGES and no static CJK remains untagged", () => {
  const html = fs.readFileSync(new URL("../dashboard.html", import.meta.url), "utf8");
  const keys = new Set();
  for (const attr of ["data-i18n", "data-i18n-placeholder", "data-i18n-title", "data-i18n-aria-label"]) {
    const re = new RegExp(`${attr}="([^"]+)"`, "g");
    for (const m of html.matchAll(re)) keys.add(m[1]);
  }
  assert.ok(keys.size > 100);
  const missing = [...keys].filter(k => !(k in MESSAGES["zh-CN"]));
  assert.deepEqual(missing, [], `missing i18n keys: ${missing.join(", ")}`);

  // Remove tags that declare data-i18n and verify no raw CJK text nodes remain (except 简 / 繁 buttons)
  const stripped = html
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<button id="lang-btn-zh-CN"[^>]*>简<\/button>/, "")
    .replace(/<button id="lang-btn-zh-HK"[^>]*>繁<\/button>/, "")
    .replace(/<([a-z0-9-]+)[^>]*\bdata-i18n="[^"]+"[^>]*>[^<]*<\/\1>/gi, "")
    .replace(/<[^>]+>/g, " ");
  const leftover = stripped.match(/[\u4e00-\u9fff]+/g) || [];
  assert.deepEqual(leftover, [], `untagged CJK text in dashboard.html: ${leftover.join(", ")}`);
});

test("normalizeLang, t interpolation, locales, and weekday labels behave accurately", () => {
  assert.equal(normalizeLang("en-US"), "en");
  assert.equal(normalizeLang("en"), "en");
  assert.equal(normalizeLang("zh-HK"), "zh-HK");
  assert.equal(normalizeLang("zh-TW"), "zh-HK");
  assert.equal(normalizeLang("zh-Hant-HK"), "zh-HK");
  assert.equal(normalizeLang("zh-CN"), "zh-CN");
  assert.equal(normalizeLang("fr"), "zh-CN");

  assert.equal(getDateLocale("en"), "en-GB");
  assert.equal(getDateLocale("zh-HK"), "zh-HK");
  assert.equal(getDateLocale("zh-CN"), "zh-CN");

  assert.equal(getWeekdayLabels("en")[1], "Mon");
  assert.equal(getWeekdayLabels("zh-HK")[1], "週一");
  assert.equal(getWeekdayLabels("zh-CN")[1], "周一");

  assert.equal(t("ass.countdown.leftDay", { n: 3 }, "en"), "Due in 3d");
  assert.equal(t("ass.countdown.leftDay", { n: 3 }, "zh-HK"), "剩餘 3 天");
  assert.equal(t("ass.countdown.leftDay", { n: 3 }, "zh-CN"), "剩余 3 天");

  assert.equal(t("att.missedMore", { n: 4, total: 8 }, "en"), " +4 more");
  assert.equal(t("att.missedMore", { n: 4, total: 8 }, "zh-HK"), " 等共 8 堂");
  assert.equal(t("att.missedMore", { n: 4, total: 8 }, "zh-CN"), " 等共 8 节");
});

test("domain helpers localize countdowns, highlights, notifications, attendance labels, and validation errors", () => {
  const now = Date.parse("2026-12-25T04:00:00Z");
  const store = {
    oleItems: [
      { id: "a1", source: "ole", courseDisplay: "COMP 3500SEF", title: "Lab 1", dueAt: now + 2 * 3600_000, submitted: false }
    ],
    manualItems: [],
    overrides: {},
    notifiedKeys: {}
  };
  const settings = validateAssignmentSettings({ autoSyncIntervalHours: 6, notifyEnabled: true, notifyLeadHours: [24, 3], notifyOverdue: true }, "en");

  const enList = buildAssignmentViewList(store, now, "en");
  assert.equal(enList.items[0].countdownText, "Due in 2h");
  const hkList = buildAssignmentViewList(store, now, "zh-HK");
  assert.equal(hkList.items[0].countdownText, "剩餘 2 小時");

  const enDue = findDueNotifications(store, settings, now, "en");
  assert.match(enDue[0].title, /^Deadline \(due within 3h\): COMP 3500SEF$/);
  const hkDue = findDueNotifications(store, settings, now, "zh-HK");
  assert.match(hkDue[0].title, /^DDL 提醒（3 小時內截止）：COMP 3500SEF$/);

  assert.equal(detectNewsHighlights("Midterm Exam", "", "en")[0].label, "Exam / Test");
  assert.equal(detectNewsHighlights("Midterm Exam", "", "zh-HK")[0].label, "考試 / Test");

  const attEn = buildAttendanceProgressView({
    scheduleCourses: [{ name: "COMP 3130SEF L01 · Lecture", days: [4], time: "14:00", endTime: "15:50" }],
    lang: "en"
  });
  assert.equal(attEn.items[0].courseName, "Imported from schedule (awaiting OLE sync)");

  assert.throws(() => validateManualAssignment({ title: "" }, "Asia/Hong_Kong", "en"), /1–120 characters/);
  assert.throws(() => validateScheduleConfig({}, "en"), /Invalid Campus Hub schedule config file/);
});
