import test from "node:test";
import assert from "node:assert/strict";
import {
  OLE_ORIGIN,
  buildAssignmentViewList,
  buildCourseColorMap,
  buildCourseNewsViewList,
  detectNewsHighlights,
  extractParentUnid,
  findDueNotifications,
  getCourseHue,
  getUserIdType,
  mergeCourseNews,
  mergeOleAssignments,
  normalizeCourseColorKey,
  parseCourseFtMainHtml,
  parseCourseFtMainNewsHtml,
  parseCourseNewsJson,
  parseCoursesJson,
  parseOleDueDate,
  parseOleNewsDate,
  parseTmaStudentJson,
  pruneNotifiedKeys,
  pruneReadNewsIds,
  stripHtmlToParagraphs,
  validateAssignmentSettings,
  validateManualAssignment
} from "../assignments.js";

test("getUserIdType matches HKMU OLE sharding rule", () => {
  assert.equal(getUserIdType("s1234567"), "4");
  assert.equal(getUserIdType("t9870123"), "0");
  assert.equal(getUserIdType("staffUser"), "A");
  assert.equal(getUserIdType(""), "A");
});

test("parseOleDueDate handles date-only, datetime with <br>, and invalid dates", () => {
  const withTime = parseOleDueDate("19/10/2026<br>23:59", "Asia/Hong_Kong");
  assert.equal(withTime.hasTime, true);
  assert.equal(withTime.dueAt, Date.parse("2026-10-19T15:59:00Z"));

  const dateOnly = parseOleDueDate("7/12/2026", "Asia/Hong_Kong");
  assert.equal(dateOnly.hasTime, false);
  assert.equal(dateOnly.dueDateText, "2026-12-07");

  assert.equal(parseOleDueDate("31/02/2026", "Asia/Hong_Kong").dueAt, null);
});

test("extractParentUnid extracts uppercase UNID", () => {
  assert.equal(
    extractParentUnid("AssignmentAnswer?OpenForm&ParentUNID=aa11bb22cc33dd44ee55ff6600112233"),
    "AA11BB22CC33DD44EE55FF6600112233"
  );
  assert.equal(extractParentUnid("other"), "");
});

test("parseCoursesJson, parseTmaStudentJson, parseCourseFtMainHtml, and mergeOleAssignments work together", () => {
  const courses = parseCoursesJson({
    courses: [
      { course_code: "COMP&3500SEF", course_code_display: "COMP 3500SEF", course_name: { en: "Software Engineering" }, termcode: "2604", path: "course2604", url: "" }
    ]
  }, OLE_ORIGIN);
  assert.equal(courses.length, 1);
  assert.equal(courses[0].courseCode, "COMP3500SEF");
  assert.equal(courses[0].newsApiUrl, `${OLE_ORIGIN}/course2604/COMP3500SEF.nsf/JSON/CourseData?OpenAgent&type=news&start=1&count=20`);

  const tma = parseTmaStudentJson({
    assignments: [
      {
        coursecode: "COMP3500SEF",
        termcode: "2604",
        studentsubmitAS: "1",
        a1: {
          AssType: "Assign",
          AssTitle: "Assignment 1 - Requirements &amp; Spec",
          AssOnlineSubmission: "1",
          duedate: "20/10/2026<br>23:59",
          tmalink: "AssignmentAnswer?OpenForm&ParentUNID=11111111111111111111111111111111"
        },
        s1: { AssType: "SAMPLE", AssTitle: "Sample", duedate: "10/1/2027" }
      }
    ]
  }, courses, OLE_ORIGIN, "Asia/Hong_Kong");
  assert.equal(tma.length, 1);

  const html = `
    <script>
      var TMADBurl = "/course2604/comp3500sef_tma.nsf/";
      var menu = []; var id = 0;
      menu[id++]= new Array("question","Assign","1","","Assignment 1 - Requirements &amp; Spec","30","20/10/2026","11111111111111111111111111111111","Y","N");
      menu[id++]= new Array("question","QUIZ","1","","Midterm \\"Pop\\" Quiz","40","7/12/2026","22222222222222222222222222222222","Y","Y");
      menu[id++]= new Array("question","Assign","9","","Hidden Draft","10","12/12/2026","33333333333333333333333333333333","N","N");
    </script>
  `;
  const ft = parseCourseFtMainHtml(html, courses[0], OLE_ORIGIN, "Asia/Hong_Kong");
  assert.equal(ft.length, 2);

  const merged = mergeOleAssignments(tma, { "2604_COMP3500SEF": ft }, courses, OLE_ORIGIN, "Asia/Hong_Kong");
  assert.equal(merged.length, 2);
  assert.equal(merged[0].weight, "30");
  assert.equal(merged[1].fromCoursePageOnly, true);
});

test("manual validation, view list sorting, notifications, and pruning behave accurately", () => {
  const valid = validateManualAssignment({ title: "Project Group Form", courseCode: "COMP 3500SEF", dueDate: "2026-12-28", dueTime: "18:00" }, "Asia/Hong_Kong");
  assert.ok(valid.id.startsWith("manual:"));
  assert.throws(() => validateManualAssignment({ title: "" }));
  assert.throws(() => validateAssignmentSettings({ autoSyncIntervalHours: 0 }));

  const now = Date.parse("2026-12-25T04:00:00Z");
  const settings = validateAssignmentSettings({ autoSyncEnabled: false, autoSyncIntervalHours: 6, notifyEnabled: true, notifyLeadHours: [72, 24, 3], notifyOverdue: true });
  const store = {
    oleItems: [
      { id: "late", source: "ole", courseDisplay: "COMP 3500SEF", title: "Late", dueAt: now - 4 * 3600_000, submitted: false },
      { id: "soon", source: "ole", courseDisplay: "STAT 3660SEF", title: "Soon", dueAt: now + 2 * 3600_000, submitted: false },
      { id: "old", source: "ole", courseDisplay: "STAT 3660SEF", title: "Old", dueAt: now - 10 * 86400_000, submitted: false }
    ],
    manualItems: [valid],
    overrides: {},
    notifiedKeys: { fresh: now - 86400_000, stale: now - 31 * 86400_000 }
  };

  const view = buildAssignmentViewList(store, now);
  assert.equal(view.summary.overdueCount, 2);
  assert.equal(view.summary.urgentCount, 1);

  const due = findDueNotifications(store, settings, now);
  assert.equal(due.length, 2);
  assert.equal(due[0].item.id, "late");
  assert.equal(due[1].item.id, "soon");

  assert.deepEqual(Object.keys(pruneNotifiedKeys(store.notifiedKeys, now)), ["fresh"]);
});

test("Course News parsers, merging, highlighting, and read-state summary work safely", () => {
  const course = { courseCode: "COMP3500SEF", displayCode: "COMP 3500SEF", name: "SE", termCode: "2604", path: "course2604", url: `${OLE_ORIGIN}/course2604/COMP3500SEF.nsf` };
  assert.equal(parseOleNewsDate("2026/10/21 16:48", "Asia/Hong_Kong").publishedAt, Date.parse("2026-10-21T08:48:00Z"));
  assert.equal(stripHtmlToParagraphs("<p>Hello</p><script>alert(1)</script><p>World</p>"), "Hello\nWorld");

  const jsonItems = parseCourseNewsJson({
    course_news: [
      {
        subject: "Assignment 2",
        last_modified: "2026/10/21 16:48",
        cm_lock: "Y",
        author: "Dr. Chan",
        body: "<p>Please submit on OLE.</p><script>bad()</script>",
        attachment: [
          { name: "Guide.pdf", path: "/course2604/COMP3500SEF.nsf/Guide.pdf" },
          { name: "Bad", path: "javascript:alert(1)" }
        ]
      },
      { subject: "Hidden", last_modified: "2026/10/22 10:00", cm_lock: "N", body: "secret" }
    ]
  }, course, OLE_ORIGIN, "Asia/Hong_Kong");
  assert.equal(jsonItems.length, 1);
  assert.equal(jsonItems[0].attachments.length, 1);
  assert.doesNotMatch(jsonItems[0].bodyText, /bad\(\)|<script>/i);

  const ftHtml = `
    <script>
      var DBurl = "/course2604/comp3500sef.nsf/";
      var id=0; var menu = [];
      menu =[
        ["coursenews","Assignment 2","2026/10/21 16:48","33CFC1256396692748258E9700305A60","Y","","37476845"],
        ["coursenews","Final Exam Scope","2026/10/25 10:00","44CFC1256396692748258E9700305A61","Y","","37476846"],
        ["coursenews","Draft","2026/10/26 10:00","55CFC1256396692748258E9700305A62","N","","37476847"]
      ];
      var CourseNewsData = menu;
    </script>
  `;
  const ftItems = parseCourseFtMainNewsHtml(ftHtml, course, OLE_ORIGIN, "Asia/Hong_Kong");
  assert.equal(ftItems.length, 2);

  const merged = mergeCourseNews({ "2604_COMP3500SEF": jsonItems }, { "2604_COMP3500SEF": ftItems }, [course], OLE_ORIGIN);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].title, "Final Exam Scope");
  assert.equal(merged[0].isExam, true);
  assert.equal(merged[1].bodyText, "Please submit on OLE.");
  assert.equal(merged[1].url, `${OLE_ORIGIN}/course2604/comp3500sef.nsf/news_viewlist/33CFC1256396692748258E9700305A60?OpenDocument`);
  assert.ok(detectNewsHighlights("Make-up Lecture", "").some(t => t.type === "schedule"));

  const now = Date.parse("2026-12-25T00:00:00Z");
  assert.deepEqual(Object.keys(pruneReadNewsIds({ keep: now - 1000, drop: now - 200 * 86400_000 }, now)), ["keep"]);
  const view = buildCourseNewsViewList({ courseNews: merged, readNewsIds: { [merged[1].id]: now } });
  assert.equal(view.summary.totalCount, 2);
  assert.equal(view.summary.unreadCount, 1);
  assert.equal(view.summary.examCount, 1);
});

test("buildCourseColorMap assigns deterministic distinct hues across courses and normalizes keys", () => {
  assert.equal(normalizeCourseColorKey("COMP 3500SEF"), "COMP3500SEF");
  assert.equal(normalizeCourseColorKey("comp3500sef"), "COMP3500SEF");
  assert.equal(normalizeCourseColorKey("自定义"), "");
  assert.equal(normalizeCourseColorKey(""), "");

  const courses = Array.from({ length: 12 }, (_, i) => ({
    courseCode: `SUBJ${String(i + 1).padStart(2, "0")}`,
    displayCode: `SUBJ ${String(i + 1).padStart(2, "0")}`
  }));
  const colorMap = buildCourseColorMap({
    courses,
    oleItems: [{ courseCode: "COMP3500SEF" }],
    manualItems: [{ courseCode: "comp 3500sef" }, { courseCode: "" }],
    courseNews: [{ courseCode: "STAT 3660SEF" }]
  });

  assert.equal(getCourseHue(colorMap, "COMP 3500SEF"), getCourseHue(colorMap, "comp3500sef"));
  assert.equal(getCourseHue(colorMap, "自定义"), null);
  assert.equal(getCourseHue(colorMap, ""), null);
  assert.notEqual(getCourseHue(colorMap, "COMP3500SEF"), getCourseHue(colorMap, "STAT3660SEF"));

  const allHues = Object.values(colorMap);
  assert.ok(allHues.every(h => Number.isFinite(h) && h >= 0 && h < 360));
  assert.equal(new Set(allHues).size, allHues.length);
});
