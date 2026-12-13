import { normalizeConfirmedMonths } from "@/lib/confirmed";
import {
  normalizeExpenses,
  normalizeMonthlyApprovals,
  normalizeMonthlyApprovers,
} from "@/lib/expenses";
import {
  DEFAULT_ROLES,
  DEFAULT_ROSTER,
  normalizeRoles,
  normalizeRoster,
} from "@/lib/members";
import { localShiftStore } from "@/lib/persistence";
import { normalizeRecord, toDateKey } from "@/lib/schedule";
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

export function subscribeClock(): () => void {
  return () => {};
}

export function getClockSnapshot(): Clock {
  if (!clock) {
    const today = new Date();
    clock = {
      year: today.getFullYear(),
      month: today.getMonth(),
      dateKey: toDateKey(today),
    };
  }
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
  monthlyApprovers: [],
  workdayApprovals: [],
  expenseApprovals: [],
};

let memory: StoredState | null = null;
const listeners = new Set<() => void>();

function normalizeMap(shifts: Record<string, ShiftRecord>): Record<string, ShiftRecord> {
  const next: Record<string, ShiftRecord> = {};
  for (const [dateKey, record] of Object.entries(shifts)) {
    next[dateKey] = normalizeRecord(record);
  }
  return next;
}

function ensure(): StoredState {
  if (
    memory?.roster &&
    Array.isArray(memory.weekdayAssignments) &&
    Array.isArray(memory.confirmedMonths) &&
    Array.isArray(memory.expenses) &&
    Array.isArray(memory.monthlyApprovers) &&
    Array.isArray(memory.workdayApprovals) &&
    Array.isArray(memory.expenseApprovals)
  ) {
    return memory;
  }
  if (memory?.roster) {
    memory = {
      ...memory,
      weekdayAssignments: normalizeWeekdayAssignments(memory.weekdayAssignments),
      confirmedMonths: normalizeConfirmedMonths(memory.confirmedMonths),
      expenses: normalizeExpenses(memory.expenses),
      monthlyApprovers: normalizeMonthlyApprovers(memory.monthlyApprovers),
      workdayApprovals: normalizeMonthlyApprovals(memory.workdayApprovals),
      expenseApprovals: normalizeMonthlyApprovals(memory.expenseApprovals),
    };
    return memory;
  }
  const saved = localShiftStore.load();
  if (saved) {
    const roster = normalizeRoster(saved.roster);
    const roles = normalizeRoles(saved.roles, roster);
    memory = {
      version: 1,
      currentUserId: saved.currentUserId,
      roster,
      roles,
      weekdayAssignments: normalizeWeekdayAssignments(saved.weekdayAssignments),
      confirmedMonths: normalizeConfirmedMonths(saved.confirmedMonths),
      shifts: normalizeMap(saved.shifts),
      expenses: normalizeExpenses(saved.expenses),
      monthlyApprovers: normalizeMonthlyApprovers(saved.monthlyApprovers),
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
      monthlyApprovers: [],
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
