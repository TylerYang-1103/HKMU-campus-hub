import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAttendanceApiUrls,
  buildAttendanceProgressView,
  computeAttendancePlan,
  countScheduledSessionsForCourse,
  extractCourseAttendanceMeta,
  mergeAttendanceRecords,
  normalizeAttendanceArchive,
  normalizeAttendanceTargets,
  parseStuAttendListJson,
  validateAttendanceTargetInput
} from "../attendance-progress.js";

test("extractCourseAttendanceMeta extracts dbid from bDLStats and builds OLE progress URLs", () => {
  const course = { courseCode: "COMP3200SEF", termCode: "2604", url: "https://iole.hkmu.edu.hk/course2604/COMP3200SEF.nsf" };
  const ftHtml = `<div class="left bDLStats" data-url="/ismart/grading.nsf/tileitem_stats?Readform&amp;dbid=48258E56002A50D3&amp;term=2604&amp;courseCode=COMP3200SEF">Statistics</div>`;
  const meta = extractCourseAttendanceMeta(ftHtml, course);
  assert.equal(meta.dbid, "48258E56002A50D3");
  assert.equal(meta.termCode, "2604");
  assert.equal(meta.courseCode, "COMP3200SEF");
  assert.equal(
    meta.progressUrl,
    "https://iole.hkmu.edu.hk/ismart/grading.nsf/my_attendance?readform&termcode=2604&coursecode=COMP3200SEF&dbid=48258E56002A50D3"
  );

  const fallbackMeta = extractCourseAttendanceMeta(`<html></html>`, course);
  assert.equal(fallbackMeta.dbid, "");
  assert.equal(fallbackMeta.progressUrl, "https://iole.hkmu.edu.hk/course2604/COMP3200SEF.nsf/stu_attendance?openpage&student=y&");

  const urls = buildAttendanceApiUrls(meta, "s1234567");
  assert.ok(urls.oleUrl.includes("StuAttendList_multi?open=1&sid=s1234567"));
  assert.ok(urls.oleUrl.includes("dbid=48258E56002A50D3"));
  assert.ok(urls.iattendUrl.includes("iattend.hkmu.edu.hk/attendance/api/student_list"));
  assert.ok(urls.iattendUrl.includes("course_code=COMP3200SEF"));
});

test("parseStuAttendListJson parses L/T/P sessions, collapses suffixes, and ignores non-attendance keys", () => {
  const payload = {
    result: {
      "L02-20260903-18:00-N": {
        classdate: "2026/09/03",
        classtime: "18:00-20:00",
        submitted: { gp: "L02", status: "present", dt: "2026/9/3 18:05:27" }
      },
      "L02-20260903-18:00-C1": {
        classdate: "2026/09/03",
        classtime: "18:00-20:00",
        submitted: { gp: "L02", status: "present", st: "2026/9/3 18:10:00" }
      },
      "T08-20260904-14:00-N": {
        classdate: "2026/09/04",
        classtime: "1400-1500",
        submitted: { gp: "T08", status: "present", dt: "2026/9/4 14:25:13" }
      },
      "L02-20260910-18:00-N": {
        classdate: "2026/09/10",
        classtime: "18:00-20:00",
        submitted: { gp: "L02", status: "absent", dt: "2026/9/10 18:58:00" }
      },
      "Assignment1-N": {
        classdate: "2026/09/15",
        classtime: "23:59",
        submitted: { dt: "2026/9/15 12:00:00" }
      }
    }
  };

  const normal = parseStuAttendListJson(payload, { courseCode: "COMP3200SEF", isIattend: false });
  assert.equal(normal.length, 3);
  assert.equal(normal[1].time, "14:00 - 15:00");
  assert.equal(normal[2].submittedAt, "2026/9/3 18:05:27");

  const strict = parseStuAttendListJson(payload, { courseCode: "BUS2000BEF", isIattend: false });
  assert.equal(strict.length, 2);

  const iaRecords = parseStuAttendListJson({
    result: {
      "L01-20260917-18:00-N": {
        classdate: "2026/09/17",
        classtime: "18:00 - 20:00",
        eventname: "Lecture ( Full Time )",
        submitted: { gp: "L01", status: "present", dt: "2026/9/17 18:03:00" }
      }
    }
  }, { courseCode: "COMP3200SEF", isIattend: true });
  assert.equal(iaRecords.length, 1);

  const merged = mergeAttendanceRecords(normal, iaRecords);
  assert.equal(merged.length, 4);
});

test("countScheduledSessionsForCourse respects holiday-split dateRanges", () => {
  const entries = [
    {
      name: "COMP 3130SEF L01 · Lecture",
      days: [4],
      time: "14:00",
      endTime: "15:50",
      startDate: "2027-01-14",
      endDate: "2027-01-28",
      dateRanges: [{ start: "2027-01-14", end: "2027-01-28" }]
    },
    {
      name: "COMP 3130SEF P02 · PC Lab",
      days: [2],
      time: "10:00",
      endTime: "10:50",
      startDate: "2027-01-12",
      endDate: "2027-02-23",
      dateRanges: [
        { start: "2027-01-12", end: "2027-02-02" },
        { start: "2027-02-16", end: "2027-02-23" }
      ]
    }
  ];

  const gapNow = Date.parse("2027-02-10T04:00:00Z");
  const gap = countScheduledSessionsForCourse(entries, gapNow, "Asia/Hong_Kong");
  assert.equal(gap.totalPlanned, 9);
  assert.equal(gap.elapsed, 7);
  assert.equal(gap.elapsedSessions.some(s => s.date === "2027-02-09"), false);
});

test("normalizeAttendanceTargets, validateAttendanceTargetInput, and computeAttendancePlan cover all states", () => {
  const normalized = normalizeAttendanceTargets({
    "2700_COMP3130SEF": { targetPercent: 80, totalOverride: 20 },
    badPct: { targetPercent: 101, totalOverride: 10 },
    badOverride: { targetPercent: 75, totalOverride: 999 }
  });
  assert.deepEqual(normalized, {
    "2700_COMP3130SEF": { targetPercent: 80, totalOverride: 20 },
    badOverride: { targetPercent: 75, totalOverride: null }
  });

  assert.deepEqual(validateAttendanceTargetInput({ targetPercent: 85, totalOverride: "" }), {
    targetPercent: 85,
    totalOverride: null
  });
  assert.throws(() => validateAttendanceTargetInput({ targetPercent: 0, totalOverride: null }));
  assert.throws(() => validateAttendanceTargetInput({ targetPercent: 80, totalOverride: 250 }));

  const safe = computeAttendancePlan({ targetPercent: 80, totalPlanned: 20, hasScheduleDates: true, elapsed: 4, attendedCount: 4, rate: 100 });
  assert.equal(safe.requiredSessions, 16);
  assert.equal(safe.maxAllowedMisses, 4);
  assert.equal(safe.remainingMissAllowance, 4);
  assert.equal(safe.planState, "safe");

  const warn = computeAttendancePlan({ targetPercent: 80, totalPlanned: 20, hasScheduleDates: true, elapsed: 6, attendedCount: 3, rate: 50 });
  assert.equal(warn.remainingMissAllowance, 1);
  assert.equal(warn.planState, "warn");

  const tight = computeAttendancePlan({ targetPercent: 80, totalPlanned: 20, hasScheduleDates: true, elapsed: 6, attendedCount: 2, rate: 33 });
  assert.equal(tight.remainingMissAllowance, 0);
  assert.equal(tight.planState, "tight");

  const impossible = computeAttendancePlan({ targetPercent: 80, totalPlanned: 20, hasScheduleDates: true, elapsed: 6, attendedCount: 1, rate: 17 });
  assert.equal(impossible.remainingMissAllowance, -1);
  assert.equal(impossible.impossible, true);
  assert.equal(impossible.maxPossibleRate, 75);
  assert.equal(impossible.planState, "impossible");

  const achieved = computeAttendancePlan({ targetPercent: 80, totalPlanned: 20, hasScheduleDates: true, elapsed: 18, attendedCount: 16, rate: 89 });
  assert.equal(achieved.achieved, true);
  assert.equal(achieved.planState, "achieved");

  const tracking = computeAttendancePlan({ targetPercent: 80, totalOverride: 20, hasScheduleDates: false, elapsed: 0, attendedCount: 5, rate: null });
  assert.equal(tracking.totalSource, "manual");
  assert.equal(tracking.planState, "tracking");

  const needsTotal = computeAttendancePlan({ targetPercent: 80, hasScheduleDates: false, elapsed: 0, attendedCount: 2, rate: null });
  assert.equal(needsTotal.planState, "needs_total");
});

test("buildAttendanceProgressView integrates schedule, archive snapshots, deleted list, and targets", () => {
  const archive = normalizeAttendanceArchive({
    folders: [{ id: "f1", name: "2026 秋", createdAt: 1 }],
    courseFolders: { "2604_COMP3200SEF": "f1" },
    deletedKeys: { "2504_OLD1000": 10 },
    snapshots: {
      "2604_COMP3200SEF": {
        key: "2604_COMP3200SEF",
        courseCode: "COMP3200SEF",
        courseDisplay: "COMP 3200SEF",
        courseName: "Database Management",
        termCode: "2604",
        records: [{ sessionId: "L01-20260903-18:00", date: "2026-09-03", time: "18:00 - 20:00", category: "lecture", group: "L01", eventName: "Lecture", submittedAt: "2026/9/3 18:05:00", source: "ole" }]
      },
      "2504_OLD1000": {
        key: "2504_OLD1000",
        courseCode: "OLD1000",
        courseDisplay: "OLD 1000",
        courseName: "Archived Sample",
        termCode: "2504",
        records: []
      }
    }
  });

  const view = buildAttendanceProgressView({
    courses: [{ courseCode: "COMP3130SEF", displayCode: "COMP 3130SEF", name: "Mobile App", termCode: "2700", url: "" }],
    attendanceByCourse: {
      "2700_COMP3130SEF": {
        records: [{ sessionId: "L01-20270114-14:00", date: "2027-01-14", time: "14:00 - 15:50", category: "lecture", group: "L01", eventName: "Lecture", submittedAt: "2027/1/14 14:05:00", source: "ole" }]
      }
    },
    attendanceArchive: archive,
    attendanceTargets: { "2700_COMP3130SEF": { targetPercent: 75, totalOverride: null } },
    scheduleCourses: [
      { name: "COMP 3130SEF L01 · Lecture", days: [4], time: "14:00", endTime: "15:50", startDate: "2027-01-14", endDate: "2027-02-04", dateRanges: [{ start: "2027-01-14", end: "2027-02-04" }] }
    ],
    now: Date.parse("2027-01-22T04:00:00Z"),
    timeZone: "Asia/Hong_Kong"
  });

  assert.equal(view.items.length, 1);
  assert.equal(view.items[0].plan.targetPercent, 75);
  assert.equal(view.items[0].plan.requiredSessions, 3);
  assert.equal(view.items[0].plan.maxAllowedMisses, 1);
  assert.equal(view.items[0].plan.remainingMissAllowance, 0);
  assert.equal(view.items[0].plan.planState, "tight");
  assert.equal(view.summary.atRiskTargetCount, 1);
  assert.equal(view.archivedItems.length, 1);
  assert.equal(view.archivedItems[0].folderName, "2026 秋");
  assert.equal(view.deletedItems.length, 1);
});

test("buildAttendanceProgressView pairs business course codes like FIN B280F and ignores disabled schedule entries", () => {
  const view = buildAttendanceProgressView({
    courses: [{ courseCode: "FINB280F", displayCode: "FIN B280F", name: "Corporate Finance", termCode: "2700", url: "" }],
    attendanceByCourse: {
      "2700_FINB280F": {
        records: [{ sessionId: "L01-20270114-14:00", date: "2027-01-14", time: "14:00 - 15:50", category: "lecture", group: "L01", eventName: "Lecture", submittedAt: "2027/1/14 14:05:00", source: "ole" }]
      }
    },
    scheduleCourses: [
      {
        name: "FIN B280F L01 · Lecture",
        days: [4],
        time: "14:00",
        endTime: "15:50",
        startDate: "2027-01-14",
        endDate: "2027-01-28",
        dateRanges: [{ start: "2027-01-14", end: "2027-01-28" }],
        enabled: true
      },
      {
        name: "OFF 1000F L01 · Lecture",
        days: [1],
        time: "09:00",
        endTime: "10:50",
        startDate: "2027-01-11",
        endDate: "2027-01-25",
        dateRanges: [{ start: "2027-01-11", end: "2027-01-25" }],
        enabled: false
      }
    ],
    now: Date.parse("2027-01-22T04:00:00Z"),
    timeZone: "Asia/Hong_Kong"
  });

  assert.equal(view.items.length, 1);
  assert.equal(view.items[0].courseCode, "FINB280F");
  assert.equal(view.items[0].source, "ole");
  assert.equal(view.items[0].schedule.elapsed, 2);
  assert.equal(view.items[0].attendedCount, 1);
  assert.equal(view.summary.missedCount, 1);
});
