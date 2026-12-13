import { daysInMonth, garbageTypeOf, parseDateKey, toDateKey } from "@/lib/schedule";
import type { ShiftRecord, WeekdayAssignment } from "@/lib/types";

/** 曜日担当の曜日。2=火曜、3=水曜、4=木曜、5=金曜、6=土曜。 */
export const WORK_WEEKDAYS = [2, 3, 4, 5, 6] as const;
export type WorkWeekday = (typeof WORK_WEEKDAYS)[number];

export const WORK_WEEKDAY_LABELS: Record<WorkWeekday, string> = {
  2: "火曜",
  3: "水曜",
  4: "木曜",
  5: "金曜",
  6: "土曜",
};

function isWorkWeekday(value: unknown): value is WorkWeekday {
  return (
    typeof value === "number" &&
    (value === 2 || value === 3 || value === 4 || value === 5 || value === 6)
  );
}

/** 保存済みの曜日担当を整える。月ごとに曜日1つにつき1人だけ残す。名簿にいない人の担当は落とす。 */
export function normalizeWeekdayAssignments(
  value: unknown,
  validMemberIds?: ReadonlySet<string>,
): WeekdayAssignment[] {
  if (!Array.isArray(value)) return [];
  const byKey = new Map<string, WeekdayAssignment>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as Partial<WeekdayAssignment>;
    if (!Number.isInteger(record.year) || !Number.isInteger(record.month)) continue;
    if (!isWorkWeekday(record.weekday)) continue;
    if (typeof record.memberId !== "string" || record.memberId.length === 0) continue;
    if (validMemberIds && !validMemberIds.has(record.memberId)) continue;
    byKey.set(`${record.year}-${record.month}-${record.weekday}`, {
      year: record.year as number,
      month: record.month as number,
      weekday: record.weekday,
      memberId: record.memberId,
    });
  }
  return [...byKey.values()].sort(
    (a, b) =>
      a.year - b.year || a.month - b.month || a.weekday - b.weekday,
  );
}

export function assignmentsForMonth(
  assignments: readonly WeekdayAssignment[],
  year: number,
  month: number,
): WeekdayAssignment[] {
  return assignments.filter((item) => item.year === year && item.month === month);
}

export function assigneeForWeekday(
  assignments: readonly WeekdayAssignment[],
  year: number,
  month: number,
  weekday: number,
): string | null {
  const found = assignments.find(
    (item) => item.year === year && item.month === month && item.weekday === weekday,
  );
  return found?.memberId ?? null;
}

/**
 * 月の曜日担当を、その月のシフトへ反映する。
 * すでに担当が決まっている日・交代を募集している日は上書きしない。
 * 反映先の月が報酬確定済みのときは、呼び出し側で適用しないこと。
 */
export function applyWeekdayAssignments(
  shifts: Record<string, ShiftRecord>,
  assignments: readonly WeekdayAssignment[],
  year: number,
  month: number,
): Record<string, ShiftRecord> {
  const next: Record<string, ShiftRecord> = { ...shifts };
  for (const date of daysInMonth(year, month)) {
    if (garbageTypeOf(date) === "off") continue;
    const memberId = assigneeForWeekday(assignments, year, month, date.getDay());
    if (!memberId) continue;
    const dateKey = toDateKey(date);
    const current = next[dateKey];
    const slot = current?.slots[0];
    // 担当済み・交代募集中の日は、そのまま残す。
    if (slot?.assigneeId || slot?.seekingReplacement) continue;
    // 2枠目の状態はそのまま残し、1枠目だけ曜日担当で埋める。
    const slots = current?.slots?.length
      ? current.slots.map((item, index) =>
          index === 0 ? { assigneeId: memberId, seekingReplacement: false } : item,
        )
      : [{ assigneeId: memberId, seekingReplacement: false }];
    next[dateKey] = {
      capacity: current?.capacity === 2 ? 2 : 1,
      note: current?.note ?? "",
      handover: current?.handover ?? "",
      afternoonAttendance: current?.afternoonAttendance ?? false,
      slots,
    };
  }
  return next;
}

/** 前の月の曜日担当を、そのまま翌月の担当として使うための写し。 */
export function copyAssignmentsToMonth(
  assignments: readonly WeekdayAssignment[],
  fromYear: number,
  fromMonth: number,
  toYear: number,
  toMonth: number,
): WeekdayAssignment[] {
  return assignmentsForMonth(assignments, fromYear, fromMonth).map((item) => ({
    year: toYear,
    month: toMonth,
    weekday: item.weekday,
    memberId: item.memberId,
  }));
}

export function weekdayOfDateKey(dateKey: string): number {
  return parseDateKey(dateKey).getDay();
}
