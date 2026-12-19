import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function emit(rel) {
  const sourcePath = path.join(root, rel);
  const source = readFileSync(sourcePath, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    },
    fileName: sourcePath,
  }).outputText;
  return output.replaceAll(/from ["'](@\/[^"']+)["']/g, (_, spec) => {
    return `from "./${path.basename(spec.slice(2))}.mjs"`;
  });
}

const outDir = mkdtempSync(path.join(tmpdir(), "pay-check-"));
for (const rel of ["src/lib/schedule.ts", "src/lib/summary.ts", "src/lib/expenses.ts"]) {
  writeFileSync(path.join(outDir, `${path.basename(rel, ".ts")}.mjs`), emit(rel));
}

const { BASE_REWARD, AFTERNOON_ATTENDANCE_BONUS, dayPay } = await import(
  pathToFileURL(path.join(outDir, "schedule.mjs")).href
);
const { summarizeMonth, summaryCsv } = await import(
  pathToFileURL(path.join(outDir, "summary.mjs")).href
);
const { APPROVAL_REWARD, approvalRewardsForMonth, reimbursementTotals } = await import(
  pathToFileURL(path.join(outDir, "expenses.mjs")).href
);

assert.equal(BASE_REWARD, 6000);
assert.equal(AFTERNOON_ATTENDANCE_BONUS, 5000);
assert.equal(APPROVAL_REWARD, 3000);
assert.equal(dayPay({ afternoonAttendance: false }), 6000);
assert.equal(dayPay({ afternoonAttendance: true }), 11000);

const members = [{ id: "a" }, { id: "b" }];

function shiftDay(afternoon, assignees) {
  return {
    date: "2026-12-02",
    garbageType: "burnable",
    capacity: assignees.length > 1 ? 2 : 1,
    note: "",
    handover: "",
    afternoonAttendance: afternoon,
    slots: assignees.map((assigneeId) => ({ assigneeId, seekingReplacement: false })),
  };
}

const patterns = [
  [false, [null]],
  [false, ["a"]],
  [false, ["a", "b"]],
  [false, ["a", null]],
  [true, [null]],
  [true, ["a"]],
  [true, ["b", "a"]],
  [true, [null, "b"]],
];

for (const [afternoon, assignees] of patterns) {
  const summary = summarizeMonth([shiftDay(afternoon, assignees)], null, members, []);
  const unit = afternoon ? 11000 : 6000;
  const filled = assignees.filter((id) => id);
  assert.equal(summary.confirmedPay, filled.length * unit, `${afternoon} ${assignees.join(",")}`);
  for (const member of members) {
    const row = summary.members.find((item) => item.memberId === member.id);
    const count = assignees.filter((id) => id === member.id).length;
    assert.equal(row.pay, count * unit);
    assert.equal(row.count, count);
    assert.equal(row.afternoonCount, afternoon ? count : 0);
    assert.equal(row.afternoonBonus, afternoon ? count * 5000 : 0);
  }
}

const withOffDay = summarizeMonth(
  [
    { ...shiftDay(true, ["a"]), garbageType: "off" },
    shiftDay(false, ["b"]),
  ],
  null,
  members,
  [],
);
assert.equal(withOffDay.confirmedPay, 6000);
assert.equal(withOffDay.members.find((row) => row.memberId === "a").pay, 0);
assert.equal(withOffDay.members.find((row) => row.memberId === "b").pay, 6000);

const approval = {
  year: 2026,
  month: 11,
  approvedBy: "a",
  approvedOn: "2027-01-05",
};
assert.deepEqual(approvalRewardsForMonth([approval], 2026, 11), [
  { memberId: "a", kind: "workday", amount: 3000 },
]);
assert.deepEqual(approvalRewardsForMonth([approval], 2026, 10), []);
assert.deepEqual(approvalRewardsForMonth([], 2026, 11), []);

const withReward = summarizeMonth([shiftDay(false, ["b"])], null, members, [
  { memberId: "a", kind: "workday", amount: APPROVAL_REWARD },
]);
assert.equal(withReward.confirmedPay, 6000);
assert.equal(withReward.approverPay, 3000);
assert.equal(withReward.members.find((row) => row.memberId === "b").pay, 6000);

const worker = { id: "b", room: "309", name: "舩本" };
const officer = { id: "a", room: "理事会", name: "理事長" };
const personalCsv = summaryCsv(2026, 10, withReward, [worker]);
assert.equal(personalCsv.includes("承認報酬"), false);
assert.equal(personalCsv.includes("3000"), false);
assert.match(personalCsv, /月の合計,,,,,6000/);
const payrollCsv = summaryCsv(2026, 10, withReward, [worker], [worker, officer]);
assert.match(payrollCsv, /承認報酬（稼働日）,理事会 理事長,,,,3000/);
assert.equal(payrollCsv.includes("削除された管理人"), false);
assert.match(payrollCsv, /月の合計,,,,,9000/);

const expense = (status, memberId, amount) => ({
  year: 2026,
  month: 10,
  status,
  submittedBy: memberId,
  amount,
});
assert.deepEqual(
  reimbursementTotals(
    [expense("submitted", "b", 100), expense("approved", "b", 400), expense("settled", "b", 500), expense("approved", "a", 200)],
    2026,
    10,
  ),
  [
    { memberId: "b", amount: 900 },
    { memberId: "a", amount: 200 },
  ],
);
const withExpenses = summaryCsv(2026, 10, withReward, [worker], [worker, officer], [
  { memberId: "b", amount: 900 },
  { memberId: "a", amount: 200 },
]);
assert.match(withExpenses, /309,舩本,1,0,0,6000,900,6900/);
assert.match(withExpenses, /承認報酬（稼働日）,理事会 理事長,,,,3000,,3000/);
assert.match(withExpenses, /月の合計,,,,,9000,1100,10100/);
const personalWithExpense = summaryCsv(2026, 10, withReward, [worker], undefined, [
  { memberId: "b", amount: 900 },
]);
assert.equal(personalWithExpense.includes("承認報酬"), false);
assert.match(personalWithExpense, /309,舩本,1,0,0,6000,900,6900/);
assert.match(personalWithExpense, /月の合計,,,,,6000,900,6900/);

console.log(`pay rules: ${patterns.length} shift patterns passed`);
console.log("node " + process.version + ", typescript " + ts.version);
