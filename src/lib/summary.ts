import {
  AFTERNOON_ATTENDANCE_BONUS,
  dayPay,
  monthTitle,
  rewardOf,
} from "@/lib/schedule";
import type { ApprovalReward, ReimbursementTotal } from "@/lib/expenses";
import type { Member, ShiftDay } from "@/lib/types";

export type MemberSummary = {
  memberId: string;
  count: number;
  /** 午後の立会いがあった回数。 */
  afternoonCount: number;
  /** 午後の立会いの加算（＋5,000円×回数）。 */
  afternoonBonus: number;
  pay: number;
};

export type MonthSummary = {
  totalSlots: number;
  filledSlots: number;
  openSlots: number;
  seekingSlots: number;
  confirmedPay: number;
  potentialPay: number;
  /** その月の承認報酬の一覧（稼働日の承認ボタンを押した人に1件3,000円）。 */
  approverRewards: ApprovalReward[];
  /** その月の承認報酬の合計。 */
  approverPay: number;
  members: MemberSummary[];
  simulation: {
    extraPay: number;
    extraCount: number;
    swapCount: number;
  };
};

/** 福利厚生プール：年間10回以上担当した人1人あたり5,000円（表示のみ）。 */
export const WELFARE_POOL_PER_PERSON = 5000;
export const WELFARE_POOL_MIN_COUNT = 10;

export type WelfarePool = {
  eligible: { memberId: string; count: number }[];
  poolTotal: number;
};

export function welfarePool(
  yearSummaries: readonly MonthSummary[],
  members: readonly Member[],
): WelfarePool {
  const counts = new Map<string, number>();
  for (const summary of yearSummaries) {
    for (const row of summary.members) {
      counts.set(row.memberId, (counts.get(row.memberId) ?? 0) + row.count);
    }
  }
  const eligible = members
    .filter((member) => !member.office && !member.boardOfficer)
    .map((member) => ({ memberId: member.id, count: counts.get(member.id) ?? 0 }))
    .filter((row) => row.count >= WELFARE_POOL_MIN_COUNT)
    .sort((a, b) => b.count - a.count);
  return {
    eligible,
    poolTotal: eligible.length * WELFARE_POOL_PER_PERSON,
  };
}

export function summarizeMonth(
  days: ShiftDay[],
  userId: string | null,
  members: Member[],
  approverRewards: ApprovalReward[] = [],
): MonthSummary {
  const workDays = days.filter((day) => day.garbageType !== "off");
  const totals = new Map<string, MemberSummary>();

  let totalSlots = 0;
  let filledSlots = 0;
  let openSlots = 0;
  let seekingSlots = 0;
  let confirmedPay = 0;
  let potentialPay = 0;
  let extraPay = 0;
  let extraCount = 0;
  let swapCount = 0;

  for (const day of workDays) {
    const unit = dayPay(day);
    const alreadyMine = Boolean(
      userId && day.slots.some((slot) => slot.assigneeId === userId),
    );
    let emptyForMe = 0;
    let swapForMe = 0;

    for (const slot of day.slots) {
      totalSlots += 1;
      potentialPay += unit;
      if (slot.seekingReplacement) seekingSlots += 1;
      if (slot.assigneeId) {
        filledSlots += 1;
        confirmedPay += unit;
        const current = totals.get(slot.assigneeId) ?? {
          memberId: slot.assigneeId,
          count: 0,
          afternoonCount: 0,
          afternoonBonus: 0,
          pay: 0,
        };
        current.count += 1;
        if (day.afternoonAttendance) {
          current.afternoonCount += 1;
          current.afternoonBonus += AFTERNOON_ATTENDANCE_BONUS;
        }
        current.pay += unit;
        totals.set(slot.assigneeId, current);
        if (
          userId &&
          slot.seekingReplacement &&
          slot.assigneeId !== userId
        ) {
          swapForMe += 1;
        }
      } else {
        openSlots += 1;
        emptyForMe += 1;
      }
    }

    if (userId && !alreadyMine) {
      if (emptyForMe > 0) {
        extraCount += 1;
        extraPay += unit;
      } else if (swapForMe > 0) {
        extraCount += 1;
        swapCount += 1;
        extraPay += unit;
      }
    }
  }

  const listed = members.map((member) => {
    const row = totals.get(member.id);
    return {
      memberId: member.id,
      count: row?.count ?? 0,
      afternoonCount: row?.afternoonCount ?? 0,
      afternoonBonus: row?.afternoonBonus ?? 0,
      pay: row?.pay ?? 0,
    };
  });

  return {
    totalSlots,
    filledSlots,
    openSlots,
    seekingSlots,
    confirmedPay,
    potentialPay,
    approverRewards,
    approverPay: approverRewards.reduce((sum, reward) => sum + reward.amount, 0),
    members: listed,
    simulation: { extraPay, extraCount, swapCount },
  };
}

function csvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

/**
 * 表示中の月の部屋ごと報酬。Excelで開けるよう、呼び出し側でBOMを付ける。
 * 承認報酬の行は、全員分のCSVだけに入れる。名前は approverDirectory（理事会役員を含む名簿）から引く。
 * reimbursements を渡すと、承認済み・精算済みの立て替えを人ごとに足し、支払い合計を出す。
 */
export function summaryCsv(
  year: number,
  month: number,
  summary: MonthSummary,
  members: Member[],
  approverDirectory?: readonly Pick<Member, "id" | "room" | "name">[],
  reimbursements?: readonly ReimbursementTotal[],
): string {
  const expenseOf = (memberId: string) =>
    reimbursements?.find((item) => item.memberId === memberId)?.amount ?? 0;
  const rows = members.map((member) => {
    const row = summary.members.find((item) => item.memberId === member.id);
    const pay = row?.pay ?? 0;
    const expense = expenseOf(member.id);
    const cells = [
      member.room,
      member.name,
      String(row?.count ?? 0),
      String(row?.afternoonCount ?? 0),
      String(row?.afternoonBonus ?? 0),
      String(pay),
    ];
    if (reimbursements) cells.push(String(expense), String(pay + expense));
    return cells;
  });
  const count = rows.reduce((sum, row) => sum + Number(row[2]), 0);
  const afternoonTotal = rows.reduce((sum, row) => sum + Number(row[4]), 0);
  const payTotal = rows.reduce((sum, row) => sum + Number(row[5]), 0);
  const expenseTotal = reimbursements?.reduce((sum, item) => sum + item.amount, 0) ?? 0;
  const listedIds = new Set(members.map((member) => member.id));
  const directory = approverDirectory ?? members;
  const extraRows = (reimbursements ?? [])
    .filter((item) => !listedIds.has(item.memberId))
    .map((item) => {
      const member = directory.find((entry) => entry.id === item.memberId);
      return [
        member?.room ?? "",
        member ? member.name : "削除された管理人",
        "0",
        "0",
        "0",
        "0",
        String(item.amount),
        String(item.amount),
      ];
    });
  // 自分の給与CSVには承認報酬を入れない。全員分だけ、承認者の部屋と名前を1行足す。
  const rewardRows = approverDirectory
    ? summary.approverRewards.map((reward) => {
        const member = approverDirectory.find((entry) => entry.id === reward.memberId);
        const cells = [
          "承認報酬（稼働日）",
          member ? `${member.room} ${member.name}` : "削除された管理人",
          "",
          "",
          "",
          String(reward.amount),
        ];
        if (reimbursements) cells.push("", String(reward.amount));
        return cells;
      })
    : [];
  const monthPay = payTotal + (approverDirectory ? summary.approverPay : 0);
  const header = ["部屋", "名前", "担当回数", "午後立会い回数", "午後立会い加算", "報酬"];
  const total = ["合計", "", String(count), "", String(afternoonTotal), String(payTotal)];
  const monthTotal = ["月の合計", "", "", "", "", String(monthPay)];
  if (reimbursements) {
    header.push("立替経費", "支払い合計");
    total.push(String(expenseTotal), String(payTotal + expenseTotal));
    monthTotal.push(String(expenseTotal), String(monthPay + expenseTotal));
  }
  const lines = [
    ["対象月", monthTitle(year, month), "", "", "", ""],
    header,
    ...rows,
    ...extraRows,
    total,
    ...rewardRows,
    monthTotal,
  ];
  return lines.map((line) => line.map(csvCell).join(",")).join("\r\n");
}

export function summaryCsvFilename(year: number, month: number, room?: string): string {
  const monthNumber = String(month + 1).padStart(2, "0");
  const scope = room ? `-${room}` : "";
  return `給与-${year}-${monthNumber}${scope}.csv`;
}

export { rewardOf };
