import assert from "node:assert/strict";
import {
  dayPay,
  garbageTypeOf,
  previousWorkDay,
  rewardOf,
  toDateKey,
} from "../src/lib/schedule";
import { applyWeekdayAssignments } from "../src/lib/weekdayAssignments";

function on(year: number, month: number, day: number): Date {
  return new Date(year, month - 1, day);
}

assert.equal(garbageTypeOf(on(2026, 11, 1)), "off");
assert.equal(garbageTypeOf(on(2026, 11, 2)), "off");
assert.equal(garbageTypeOf(on(2026, 11, 3)), "recycle");
assert.equal(garbageTypeOf(on(2026, 11, 10)), "recycle");
assert.equal(garbageTypeOf(on(2026, 11, 17)), "recycle");
assert.equal(garbageTypeOf(on(2026, 11, 24)), "nonburnable");
assert.equal(garbageTypeOf(on(2026, 12, 22)), "nonburnable");
assert.equal(garbageTypeOf(on(2026, 12, 29)), "recycle");
assert.equal(garbageTypeOf(on(2026, 11, 4)), "burnable");
assert.equal(garbageTypeOf(on(2026, 11, 5)), "plastic");
assert.equal(garbageTypeOf(on(2026, 11, 6)), "pet");
assert.equal(garbageTypeOf(on(2026, 11, 7)), "burnable");
assert.equal(toDateKey(previousWorkDay(on(2026, 11, 5))!), "2026-11-04");
assert.equal(toDateKey(previousWorkDay(on(2026, 11, 10))!), "2026-11-07");
assert.equal(rewardOf(), 6000);
assert.equal(dayPay({ afternoonAttendance: false }), 6000);
assert.equal(dayPay({ afternoonAttendance: true }), 11000);

// 月替わり曜日担当：火曜の担当者が、その月の火曜すべてに入る。担当済みの日は上書きしない。
const assigned = applyWeekdayAssignments(
  { "2027-04-06": { capacity: 1, note: "", handover: "", afternoonAttendance: false, slots: [{ assigneeId: "someone", seekingReplacement: false }] } },
  [{ year: 2027, month: 3, weekday: 2, memberId: "tuesday-person" }],
  2027,
  3,
);
assert.equal(assigned["2027-04-13"]?.slots[0]?.assigneeId, "tuesday-person");
assert.equal(assigned["2027-04-06"]?.slots[0]?.assigneeId, "someone");
assert.equal(assigned["2027-04-07"], undefined);

console.log("schedule checks passed");
