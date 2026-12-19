import { findConfirmedMonth, normalizeConfirmedMonths } from "@/lib/confirmed";
import {
  normalizeExpenses,
  normalizeMonthlyApprovals,
} from "@/lib/expenses";
import {
  DEFAULT_ROLES,
  DEFAULT_ROSTER,
  normalizeRoles,
  normalizeRoster,
} from "@/lib/members";
import { localShiftStore } from "@/lib/persistence";
import { normalizeRecord, parseDateKey, toDateKey } from "@/lib/schedule";
import { normalizeWeekdayAssignments } from "@/lib/weekdayAssignments";
import { seedShifts } from "@/lib/seed";
import type { ShiftRecord, StoredState } from "@/lib/types";

export type Clock = {
  year: number;
  month: number;
  dateKey: string;
};

const SERVER_CLOCK: Clock = { year: 0, month: -1, dateKey: "" };
let clock: Clock | null = null;
const clockListeners = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | null = null;

function readClock(): Clock {
  const today = new Date();
  return {
    year: today.getFullYear(),
    month: today.getMonth(),
    dateKey: toDateKey(today),
  };
}

/** 日付が変わっていたら時計を取り直して、画面に知らせる。 */
function refreshClock(): Clock {
  const now = readClock();
  if (!clock || clock.dateKey !== now.dateKey) {
    clock = now;
    for (const listener of clockListeners) listener();
  }
  return clock;
}

/**
 * いまの日付。承認日・確定日のように「押した日」を残す操作では、
 * 画面を開いたときの日付ではなく、押した時点の日付を使う。
 */
export function freshClock(): Clock {
  return refreshClock();
}

export function subscribeClock(listener: () => void): () => void {
  clockListeners.add(listener);
  if (clockTimer === null && typeof window !== "undefined") {
    // 開きっぱなしでも日付が変わったら「今日」と「月が終わったか」を取り直す。
    clockTimer = setInterval(refreshClock, 30_000);
    window.addEventListener("focus", refreshClock);
    document.addEventListener("visibilitychange", refreshClock);
  }
  refreshClock();
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0 && clockTimer !== null) {
      clearInterval(clockTimer);
      clockTimer = null;
      window.removeEventListener("focus", refreshClock);
      document.removeEventListener("visibilitychange", refreshClock);
    }
  };
}

export function getClockSnapshot(): Clock {
  if (!clock) clock = readClock();
  return clock;
}

export function getServerClock(): Clock {
  return SERVER_CLOCK;
}

export function isServerClock(value: Clock): boolean {
  return value === SERVER_CLOCK;
}

const SERVER_SNAPSHOT: StoredState = {
  version: 1,
  currentUserId: null,
  roster: DEFAULT_ROSTER,
  roles: DEFAULT_ROLES,
  weekdayAssignments: [],
  confirmedMonths: [],
  shifts: {},
  expenses: [],
  workdayApprovals: [],
  expenseApprovals: [],
};

let memory: StoredState | null = null;
const listeners = new Set<() => void>();

export function normalizeMap(
  shifts: Record<string, ShiftRecord>,
  validMemberIds?: ReadonlySet<string>,
  confirmedMonths: readonly { year: number; month: number }[] = [],
): Record<string, ShiftRecord> {
  const next: Record<string, ShiftRecord> = {};
  for (const [dateKey, record] of Object.entries(shifts)) {
    const normalized = normalizeRecord(record);
    const date = parseDateKey(dateKey);
    const confirmed = findConfirmedMonth(
      confirmedMonths,
      date.getFullYear(),
      date.getMonth(),
    );
    // 名簿にいない人の担当は空き枠に戻す。確定済みの月は、消した人の担当も残す。
    if (validMemberIds && !confirmed) {
      for (const slot of normalized.slots) {
        if (slot.assigneeId && !validMemberIds.has(slot.assigneeId)) {
          slot.assigneeId = null;
          slot.seekingReplacement = false;
        }
      }
    }
    next[dateKey] = normalized;
  }
  return next;
}

function ensure(): StoredState {
  if (
    memory?.roster &&
    Array.isArray(memory.weekdayAssignments) &&
    Array.isArray(memory.confirmedMonths) &&
    Array.isArray(memory.expenses) &&
    Array.isArray(memory.workdayApprovals) &&
    Array.isArray(memory.expenseApprovals)
  ) {
    return memory;
  }
  if (memory?.roster) {
    const memberIds = new Set(memory.roster.map((entry) => entry.id));
    const confirmedMonths = normalizeConfirmedMonths(memory.confirmedMonths);
    memory = {
      ...memory,
      weekdayAssignments: normalizeWeekdayAssignments(memory.weekdayAssignments, memberIds),
      confirmedMonths,
      expenses: normalizeExpenses(memory.expenses),
      workdayApprovals: normalizeMonthlyApprovals(memory.workdayApprovals),
      expenseApprovals: normalizeMonthlyApprovals(memory.expenseApprovals),
      shifts: normalizeMap(memory.shifts, memberIds, confirmedMonths),
    };
    return memory;
  }
  const saved = localShiftStore.load();
  if (saved) {
    const roster = normalizeRoster(saved.roster);
    const roles = normalizeRoles(saved.roles, roster);
    const memberIds = new Set(roster.map((entry) => entry.id));
    const confirmedMonths = normalizeConfirmedMonths(saved.confirmedMonths);
    memory = {
      version: 1,
      currentUserId: saved.currentUserId,
      roster,
      roles,
      weekdayAssignments: normalizeWeekdayAssignments(saved.weekdayAssignments, memberIds),
      confirmedMonths,
      shifts: normalizeMap(saved.shifts, memberIds, confirmedMonths),
      expenses: normalizeExpenses(saved.expenses),
      workdayApprovals: normalizeMonthlyApprovals(saved.workdayApprovals),
      expenseApprovals: normalizeMonthlyApprovals(saved.expenseApprovals),
    };
  } else {
    const roster = DEFAULT_ROSTER.map((entry) => ({ ...entry }));
    const roles = normalizeRoles(DEFAULT_ROLES, roster);
    memory = {
      version: 1,
      currentUserId: null,
      roster,
      roles,
      weekdayAssignments: [],
      confirmedMonths: [],
      shifts: seedShifts(),
      expenses: [],
      workdayApprovals: [],
      expenseApprovals: [],
    };
  }
  return memory;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getClientSnapshot(): StoredState {
  return ensure();
}

export function getServerSnapshot(): StoredState {
  return SERVER_SNAPSHOT;
}

export function isServerSnapshot(state: StoredState): boolean {
  return state === SERVER_SNAPSHOT;
}

export function updateStore(recipe: (current: StoredState) => StoredState) {
  memory = recipe(ensure());
  for (const listener of listeners) listener();
}

/** この端末への保存に失敗したときの理由。成功したら null に戻る。 */
let saveError: string | null = null;
const saveErrorListeners = new Set<() => void>();

export function subscribeSaveError(listener: () => void): () => void {
  saveErrorListeners.add(listener);
  return () => saveErrorListeners.delete(listener);
}

export function getSaveErrorSnapshot(): string | null {
  return saveError;
}

export function getServerSaveError(): string | null {
  return null;
}

export function setSaveError(next: string | null) {
  if (saveError === next) return;
  saveError = next;
  for (const listener of saveErrorListeners) listener();
}
