import { normalizeApprovalRewards } from "@/lib/expenses";
import { summarizeMonth, type MonthSummary } from "@/lib/summary";
import type { ApprovalReward, ReimbursementTotal } from "@/lib/expenses";
import type { ConfirmedMonth, ConfirmedRewardRow, Member, ShiftDay } from "@/lib/types";

export function monthHasEnded(
  year: number,
  month: number,
  todayYear: number,
  todayMonth: number,
): boolean {
  return year < todayYear || (year === todayYear && month < todayMonth);
}

export function findConfirmedMonth<T extends { year: number; month: number }>(
  months: readonly T[],
  year: number,
  month: number,
): T | undefined {
  return months.find((item) => item.year === year && item.month === month);
}

export function normalizeConfirmedMonths(value: unknown): ConfirmedMonth[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isConfirmedMonth).map((month) => ({
    year: month.year,
    month: month.month,
    confirmedOn: month.confirmedOn,
    totalSlots: month.totalSlots,
    filledSlots: month.filledSlots,
    openSlots: month.openSlots,
    seekingSlots: month.seekingSlots,
    confirmedPay: month.confirmedPay,
    potentialPay: month.potentialPay,
    // 承認報酬は確定の記録に残す（稼働日の承認ボタンを押した人に1件3,000円）。
    approverRewards: normalizeApprovalRewards(month.approverRewards),
    // 立替経費も確定の記録に残す。記録が無い旧データは undefined のままにして、
    // 給与CSVでは現在の一覧から出すフォールバックに回す。
    reimbursements: normalizeReimbursements(month.reimbursements),
    // 旧データに口座情報が残っていても、ここで落とす。口座情報はアプリでは管理しない。
    rows: month.rows.map((row) => ({
      memberId: row.memberId,
      room: row.room,
      // 舩本さんの名前は、確定の記録に残った「船本」からも直す。
      name: row.memberId === "funamoto" && row.name === "船本" ? "舩本" : row.name,
      count: row.count,
      afternoonCount: row.afternoonCount ?? 0,
      afternoonBonus: row.afternoonBonus ?? 0,
      pay: row.pay,
      adminAtConfirm: row.adminAtConfirm,
    })),
    // 旧データに承認担当者の報酬が残っていても、ここで落とす。承認担当はアプリでは管理しない。
  }));
}

function normalizeReimbursements(
  value: unknown,
): ReimbursementTotal[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const result: ReimbursementTotal[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<ReimbursementTotal>;
    if (
      typeof record.memberId !== "string" ||
      !record.memberId ||
      typeof record.amount !== "number" ||
      !Number.isFinite(record.amount) ||
      record.amount < 0
    ) {
      continue;
    }
    result.push({ memberId: record.memberId, amount: record.amount });
  }
  return result;
}

export function buildConfirmedMonth(
  year: number,
  month: number,
  confirmedOn: string,
  days: ShiftDay[],
  members: Member[],
  approverRewards: ApprovalReward[] = [],
  reimbursements: ReimbursementTotal[] = [],
): ConfirmedMonth {
  const summary = summarizeMonth(days, null, members, approverRewards);
  const rows = members.map((member) => {
    const row = summary.members.find((item) => item.memberId === member.id);
    return {
      memberId: member.id,
      room: member.room,
      name: member.name,
      count: row?.count ?? 0,
      afternoonCount: row?.afternoonCount ?? 0,
      afternoonBonus: row?.afternoonBonus ?? 0,
      pay: row?.pay ?? 0,
      adminAtConfirm: member.role === "admin",
    } satisfies ConfirmedRewardRow;
  });
  return {
    year,
    month,
    confirmedOn,
    rows,
    totalSlots: summary.totalSlots,
    filledSlots: summary.filledSlots,
    openSlots: summary.openSlots,
    seekingSlots: summary.seekingSlots,
    confirmedPay: summary.confirmedPay,
    potentialPay: summary.potentialPay,
    approverRewards: summary.approverRewards,
    reimbursements,
  };
}

export function summaryFromConfirmed(confirmed: ConfirmedMonth): MonthSummary {
  return {
    totalSlots: confirmed.totalSlots,
    filledSlots: confirmed.filledSlots,
    openSlots: confirmed.openSlots,
    seekingSlots: confirmed.seekingSlots,
    confirmedPay: confirmed.confirmedPay,
    potentialPay: confirmed.potentialPay,
    approverRewards: normalizeApprovalRewards(confirmed.approverRewards),
    approverPay: normalizeApprovalRewards(confirmed.approverRewards).reduce(
      (sum, reward) => sum + reward.amount,
      0,
    ),
    members: confirmed.rows.map((row) => ({
      memberId: row.memberId,
      count: row.count,
      afternoonCount: row.afternoonCount ?? 0,
      afternoonBonus: row.afternoonBonus ?? 0,
      pay: row.pay,
    })),
    simulation: { extraPay: 0, extraCount: 0, swapCount: 0 },
  };
}

export function membersFromConfirmed(confirmed: ConfirmedMonth): Member[] {
  return confirmed.rows.map((row) => ({
    id: row.memberId,
    room: row.room,
    name: row.name,
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
    role: row.adminAtConfirm ? "admin" : "resident",
  }));
}

function isConfirmedMonth(value: unknown): value is ConfirmedMonth {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<ConfirmedMonth>;
  return (
    Number.isInteger(record.year) &&
    Number.isInteger(record.month) &&
    typeof record.confirmedOn === "string" &&
    Array.isArray(record.rows) &&
    typeof record.confirmedPay === "number"
  );
}
