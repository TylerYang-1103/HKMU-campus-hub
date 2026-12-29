import test from "node:test";
import assert from "node:assert/strict";
import { detectPeopleSoftPageKind, extractCourseCodeKey, layoutDayEvents, parsePeopleSoftScheduleHtml, parseTimeToMinutes } from "../ps-schedule.js";

const SAMPLE_LIST_HTML = `
  <div id="win0divDERIVED_REGFRM1_SSR_STDNTKEY_DESCR$5$">
    <span class="SSSPAGEKEYTEXT" id="DERIVED_REGFRM1_SSR_STDNTKEY_DESCR$5$">2027 Spring Term | Undergraduate (FT) | HK Metropolitan University</span>
  </div>
  <div id="win0divDERIVED_REGFRM1_DESCR20$0">
    <table><tr><td class="PAGROUPDIVIDER">COMP 3130SEF - MOBILE APPLICATION PROGRAMMING</td></tr></table>
    <span id="STATUS$0">Enrolled</span>
    <table id="CLASS_MTG_VW$scroll$0">
      <tr id="trCLASS_MTG_VW$0_row1">
        <td><a id="MTG_SECTION$0">L01</a></td>
        <td><span id="MTG_COMP$0">FT Lecture</span></td>
        <td><span id="MTG_SCHED$0">Thur 14:00 - 15:50</span></td>
        <td><span id="MTG_LOC$0">JCC / D0212</span></td>
        <td><span id="MTG_DATES$0">2027/01/14 - 2027/04/08</span></td>
      </tr>
      <tr id="trCLASS_MTG_VW$0_row2">
        <td><a id="MTG_SECTION$1">P02</a></td>
        <td><span id="MTG_COMP$1">FT PC Lab</span></td>
        <td><span id="MTG_SCHED$1">Tue 10:00 - 10:50</span></td>
        <td><span id="MTG_LOC$1">MUPC / C0412</span></td>
        <td><span id="MTG_DATES$1">2027/01/12 - 2027/02/02</span></td>
      </tr>
      <tr id="trCLASS_MTG_VW$0_row3">
        <td>&nbsp;</td>
        <td><span id="MTG_COMP$2">&nbsp;</span></td>
        <td><span id="MTG_SCHED$2">Tue 10:00 - 10:50</span></td>
        <td><span id="MTG_LOC$2">MUPC / C0412</span></td>
        <td><span id="MTG_DATES$2">2027/02/16 - 2027/04/06</span></td>
      </tr>
    </table>
  </div>
  <div id="win0divDERIVED_REGFRM1_DESCR20$1">
    <table><tr><td class="PAGROUPDIVIDER">COMP 3510SEF - SOFTWARE &amp; PROJECT MGMT</td></tr></table>
    <span id="STATUS$1">Enrolled</span>
    <table id="CLASS_MTG_VW$scroll$1">
      <tr id="trCLASS_MTG_VW$1_row1">
        <td><a id="MTG_SECTION$3">T01</a></td>
        <td><span id="MTG_COMP$3">FTTutorial</span></td>
        <td><span id="MTG_SCHED$3">Tue 13:00 - 13:50</span></td>
        <td><span id="MTG_LOC$3">HKMU / A-101</span></td>
        <td><span id="MTG_DATES$3">2027/01/12 - 2027/02/02</span></td>
      </tr>
      <tr id="trCLASS_MTG_VW$1_row2">
        <td>&nbsp;</td>
        <td><span id="MTG_COMP$4">&nbsp;</span></td>
        <td><span id="MTG_SCHED$4">TBA</span></td>
        <td><span id="MTG_LOC$4">TBA</span></td>
        <td><span id="MTG_DATES$4">2027/01/12 - 2027/04/06</span></td>
      </tr>
    </table>
  </div>
  <div id="win0divDERIVED_REGFRM1_DESCR20$2">
    <table><tr><td class="PAGROUPDIVIDER">DROP 1000 - DROPPED COURSE</td></tr></table>
    <span id="STATUS$2">Dropped</span>
    <table id="CLASS_MTG_VW$scroll$2">
      <tr id="trCLASS_MTG_VW$2_row1">
        <td><a id="MTG_SECTION$5">L01</a></td>
        <td><span id="MTG_COMP$5">FT Lecture</span></td>
        <td><span id="MTG_SCHED$5">Fri 09:00 - 10:50</span></td>
        <td><span id="MTG_LOC$5">HKMU / A-102</span></td>
        <td><span id="MTG_DATES$5">2027/01/15 - 2027/04/09</span></td>
      </tr>
    </table>
  </div>
`;

test("detectPeopleSoftPageKind distinguishes list, weekly, term_select, login, and unknown pages", () => {
  assert.equal(detectPeopleSoftPageKind(SAMPLE_LIST_HTML), "list");
  assert.equal(detectPeopleSoftPageKind('<table id="WEEKLY_SCHED_HTMLAREA"></table>'), "weekly");
  assert.equal(detectPeopleSoftPageKind('<input id="SSR_DUMMY_RECV1$sels$0">'), "term_select");
  assert.equal(detectPeopleSoftPageKind('<form action="/signon.html"><input name="userid"></form>'), "login");
  assert.equal(detectPeopleSoftPageKind("<html><body>hello</body></html>"), "unknown");
});

test("parsePeopleSoftScheduleHtml parses List View, inherits continuation rows, merges holiday splits, and skips dropped/TBA rows", () => {
  const result = parsePeopleSoftScheduleHtml(SAMPLE_LIST_HTML);
  assert.equal(result.kind, "list");
  assert.equal(result.termTitle, "2027 Spring Term");
  assert.equal(result.skippedCount, 1);
  assert.equal(result.items.length, 3);

  const [p02, t01, l01] = result.items;
  assert.equal(p02.name, "COMP 3130SEF P02 · PC Lab");
  assert.deepEqual(p02.days, [2]);
  assert.equal(p02.time, "10:00");
  assert.equal(p02.endTime, "10:50");
  assert.equal(p02.room, "MUPC / C0412");
  assert.equal(p02.startDate, "2027-01-12");
  assert.equal(p02.endDate, "2027-04-06");
  assert.equal(p02.segmentCount, 2);
  assert.deepEqual(p02.dateRanges, [
    { start: "2027-01-12", end: "2027-02-02" },
    { start: "2027-02-16", end: "2027-04-06" }
  ]);

  assert.equal(t01.name, "COMP 3510SEF T01 · Tutorial");
  assert.equal(t01.courseTitle, "SOFTWARE & PROJECT MGMT");
  assert.deepEqual(t01.days, [2]);
  assert.equal(t01.time, "13:00");

  assert.equal(l01.name, "COMP 3130SEF L01 · Lecture");
  assert.deepEqual(l01.days, [4]);
  assert.equal(l01.time, "14:00");
  assert.equal(l01.room, "JCC / D0212");

  const weekly = parsePeopleSoftScheduleHtml('<table id="WEEKLY_SCHED_HTMLAREA"></table>');
  assert.equal(weekly.kind, "weekly");
  assert.deepEqual(weekly.items, []);
});

test("parseTimeToMinutes, extractCourseCodeKey, and layoutDayEvents compute non-overlapping lanes", () => {
  assert.equal(parseTimeToMinutes("09:30"), 570);
  assert.equal(parseTimeToMinutes("24:00"), null);
  assert.equal(extractCourseCodeKey("COMP 3130SEF L01 · Lecture"), "COMP3130SEF");
  assert.equal(extractCourseCodeKey("FIN B280F S01 · Corporate Finance"), "FINB280F");
  assert.equal(extractCourseCodeKey("BUS B200F L01 · Lecture"), "BUSB200F");
  assert.equal(extractCourseCodeKey("ACT B211F T02"), "ACTB211F");
  assert.equal(extractCourseCodeKey("My Custom Seminar"), "MYCUSTOMSEMINAR");

  const laid = layoutDayEvents([
    { id: "a", startMin: 540, endMin: 660 },
    { id: "b", startMin: 600, endMin: 720 },
    { id: "c", startMin: 660, endMin: 780 },
    { id: "d", startMin: 900, endMin: 960 }
  ]);
  const byId = Object.fromEntries(laid.map(e => [e.id, e]));
  assert.equal(byId.a.colCount, 2);
  assert.equal(byId.b.colCount, 2);
  assert.equal(byId.c.colCount, 2);
  assert.equal(byId.a.colIndex, 0);
  assert.equal(byId.b.colIndex, 1);
  assert.equal(byId.c.colIndex, 0);
  assert.equal(byId.d.colCount, 1);
  assert.equal(byId.d.colIndex, 0);
});
