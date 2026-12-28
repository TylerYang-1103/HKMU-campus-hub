import test from "node:test";
import assert from "node:assert/strict";
import { emptyScheduleConfig, findDueClassReminders, nextClassOccurrence, pruneClassNotified, validateScheduleConfig } from "../schedule.js";
import { zonedEpoch, zonedParts } from "../time.js";

function fixture() {
  const cfg = emptyScheduleConfig();
  cfg.settings.classReminderEnabled = true;
  cfg.settings.classReminderLeadMinutes = 15;
  cfg.courses = [
    {
      id: "c1",
      name: "COMP 3500SEF Lecture",
      room: "JCC E0302",
      days: [1, 3, 5],
      time: "09:30",
      url: "https://iole.hkmu.edu.hk/course2604/COMP3500SEF.nsf",
      startDate: "",
      endDate: "",
      enabled: true
    }
  ];
  return cfg;
}

test("timezone helpers handle cross-day and DST cleanly", () => {
  assert.equal(zonedEpoch("2026-10-01", "09:30", "Asia/Hong_Kong"), Date.parse("2026-10-01T01:30:00Z"));
  assert.equal(zonedParts(Date.parse("2026-09-30T16:10:00Z"), "Asia/Hong_Kong").date, "2026-10-01");
  assert.equal(zonedEpoch("2026-03-08", "02:30", "America/New_York"), null);
});

test("validateScheduleConfig validates fields and rejects bad URLs or dates", () => {
  const cfg = fixture();
  cfg.courses[0].endTime = "10:50";
  cfg.courses[0].dateRanges = [
    { start: "2027-02-16", end: "2027-04-06" },
    { start: "2027-01-12", end: "2027-02-02" },
    { start: "2027-01-12", end: "2027-02-02" }
  ];
  const validated = validateScheduleConfig(cfg);
  assert.equal(validated.courses[0].endTime, "10:50");
  assert.deepEqual(validated.courses[0].dateRanges, [
    { start: "2027-01-12", end: "2027-02-02" },
    { start: "2027-02-16", end: "2027-04-06" }
  ]);

  for (const mutate of [
    c => { c.settings.timeZone = "invalid-zone"; },
    c => { c.settings.classReminderLeadMinutes = 0; },
    c => { c.courses[0].url = "javascript:alert(1)"; },
    c => { c.courses[0].time = "24:00"; },
    c => { c.courses[0].endTime = "99:00"; },
    c => { c.courses[0].startDate = "2026-02-30"; },
    c => { c.courses[0].startDate = "2026-12-10"; c.courses[0].endDate = "2026-12-01"; },
    c => { c.courses[0].dateRanges = [{ start: "2027-03-01", end: "2027-02-01" }]; },
    c => { c.courses[0].dateRanges = "bad"; }
  ]) {
    const copy = structuredClone(cfg);
    mutate(copy);
    assert.throws(() => validateScheduleConfig(copy));
  }
});

test("nextClassOccurrence and findDueClassReminders honor lead window and deduplication", () => {
  const cfg = fixture();
  // Friday 2026-12-25 09:20 HKT -> 01:20 UTC
  const now = Date.parse("2026-12-25T01:20:00Z");
  const next = nextClassOccurrence(cfg, now);
  assert.ok(next);
  assert.equal(next.at, Date.parse("2026-12-25T01:30:00Z"));

  const due = findDueClassReminders(cfg, {}, now);
  assert.equal(due.length, 1);
  assert.equal(due[0].minutesLeft, 10);

  const deduped = findDueClassReminders(cfg, { [due[0].key]: now }, now);
  assert.deepEqual(deduped, []);

  cfg.settings.classReminderEnabled = false;
  assert.deepEqual(findDueClassReminders(cfg, {}, now), []);

  const pruned = pruneClassNotified({ fresh: now - 86400_000, old: now - 8 * 86400_000 }, now);
  assert.deepEqual(Object.keys(pruned), ["fresh"]);
});
