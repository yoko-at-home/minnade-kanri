"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { buildConfirmedMonth, findConfirmedMonth, monthHasEnded } from "@/lib/confirmed";
import {
  approvalForMonth,
  approvalRewardsForMonth,
  LOCAL_STORAGE_BUDGET,
  normalizeExpenses,
  normalizeMonthlyApprovals,
  reimbursementTotals,
  type Expense,
  type MonthlyApproval,
} from "@/lib/expenses";
import {
  ADMIN_LIMIT,
  emailError,
  membersFrom,
  PASSPHRASE,
  profileError,
  type MemberEdits,
} from "@/lib/members";
import { localShiftStore } from "@/lib/persistence";
import {
  addMonths,
  daysInMonth,
  defaultRecord,
  formatLongDate,
  garbageTypeOf,
  normalizeRecord,
  parseDateKey,
  previousWorkDay,
  toDateKey,
} from "@/lib/schedule";
import { seedShifts } from "@/lib/seed";
import {
  freshClock,
  getClientSnapshot,
  getClockSnapshot,
  getSaveErrorSnapshot,
  getServerClock,
  getServerSaveError,
  getServerSnapshot,
  isServerClock,
  isServerSnapshot,
  setSaveError,
  subscribe,
  subscribeClock,
  subscribeSaveError,
  updateStore,
} from "@/lib/store";
import type {
  ActionResult,
  ConfirmedMonth,
  Member,
  Role,
  ShiftDay,
  ShiftRecord,
  WeekdayAssignment,
} from "@/lib/types";
import {
  applyWeekdayAssignments,
  WORK_WEEKDAYS,
  type WorkWeekday,
} from "@/lib/weekdayAssignments";

type ViewMonth = { year: number; month: number };

// 管理人＝理事会役員でも管理会社の担当でもない人。システム管理者と代理人も管理人。
function isManagerUser(user: Member | null | undefined): boolean {
  return Boolean(user && !user.boardOfficer && !user.office);
}

type HandoverNote = {
  label: string;
  text: string;
  names: string;
};

type AppContextValue = {
  ready: boolean;
  /** この端末への保存に失敗したときの理由。成功したら null に戻る。 */
  saveError: string | null;
  currentUser: Member | null;
  members: Member[];
  setMemberRole: (memberId: string, role: Role) => ActionResult;
  /** システム管理代理人を1名指定する。nullで外す。システム管理者だけが使える。 */
  setDeputy: (memberId: string | null) => ActionResult;
  addMember: (room: string, name: string) => ActionResult;
  updateMember: (memberId: string, edits: MemberEdits) => ActionResult;
  removeMember: (memberId: string) => ActionResult;
  weekdayAssignments: WeekdayAssignment[];
  confirmedMonths: ConfirmedMonth[];
  confirmMonth: (year: number, month: number) => ActionResult;
  /** 月ごとの稼働日の承認。理事会役員は承認だけ（確定はシステム管理者だけ）。 */
  workdayApprovals: MonthlyApproval[];
  /** 月ごとの経費のまとめ承認。 */
  expenseApprovals: MonthlyApproval[];
  /** その月の稼働日を承認する（月1回）。承認すると管理会社と三役にメールを送る。 */
  approveWorkdays: (year: number, month: number) => ActionResult;
  /** その月の未承認の立て替えをまとめて承認する（月1回）。 */
  approveExpensesMonth: (year: number, month: number) => ActionResult;
  /** 自分のメールアドレスを登録・変更する。空にすると未登録に戻る。 */
  setMyEmail: (email: string) => ActionResult;
  /** 立て替え経費の申請。 */
  expenses: Expense[];
  submitExpense: (input: {
    date: string;
    item: string;
    amount: number;
    receipt: string;
  }) => ActionResult;
  approveExpense: (expenseId: string) => ActionResult;
  /** 精算済みにする。承認済みのものだけ。システム管理者だけが使える。 */
  settleExpense: (expenseId: string) => ActionResult;
  isMonthConfirmed: (year: number, month: number) => boolean;
  view: ViewMonth;
  today: ViewMonth;
  todayKey: string;
  login: (passphrase: string, memberId: string) => ActionResult;
  switchUser: (memberId: string) => void;
  shiftMonth: (delta: number) => void;
  goToThisMonth: () => void;
  resetDemo: () => void;
  shiftsForMonth: (year: number, month: number) => ShiftDay[];
  getShift: (dateKey: string) => ShiftDay;
  previousHandover: (dateKey: string) => HandoverNote | null;
  claim: (dateKey: string, slotIndex: number) => ActionResult;
  toggleReplacement: (dateKey: string, slotIndex: number) => ActionResult;
  setHandover: (dateKey: string, text: string) => ActionResult;
  setNote: (dateKey: string, text: string) => ActionResult;
  setAfternoonAttendance: (dateKey: string, value: boolean) => ActionResult;
  /** 募集人数を1名と2名で切り替える。全員（管理者かどうかを問わない）が使える。 */
  setCapacity: (dateKey: string, capacity: 1 | 2) => ActionResult;
  setWeekdayAssignments: (
    year: number,
    month: number,
    assignments: { weekday: WorkWeekday; memberId: string | null }[],
  ) => ActionResult;
  assign: (
    dateKey: string,
    slotIndex: number,
    memberId: string | null,
  ) => ActionResult;
};

const AppContext = createContext<AppContextValue | null>(null);
const success: ActionResult = { ok: true };

function dropAssignees(
  shifts: Record<string, ShiftRecord>,
  shouldDrop: (memberId: string) => boolean,
  confirmedMonths: readonly ConfirmedMonth[],
): Record<string, ShiftRecord> {
  const next: Record<string, ShiftRecord> = {};
  for (const [dateKey, record] of Object.entries(shifts)) {
    const date = parseDateKey(dateKey);
    if (findConfirmedMonth(confirmedMonths, date.getFullYear(), date.getMonth())) {
      next[dateKey] = record;
      continue;
    }
    next[dateKey] = {
      ...record,
      slots: record.slots.map((slot) =>
        slot.assigneeId && shouldDrop(slot.assigneeId)
          ? { assigneeId: null, seekingReplacement: false }
          : slot,
      ),
    };
  }
  return next;
}

function dayFrom(dateKey: string, shifts: Record<string, ShiftRecord>): ShiftDay {
  const garbageType = garbageTypeOf(parseDateKey(dateKey));
  if (garbageType === "off") {
    return { ...defaultRecord(), date: dateKey, garbageType };
  }
  return {
    ...normalizeRecord(shifts[dateKey] ?? defaultRecord()),
    date: dateKey,
    garbageType,
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const stored = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
  const clock = useSyncExternalStore(subscribeClock, getClockSnapshot, getServerClock);
  const ready = !isServerSnapshot(stored) && !isServerClock(clock);
  const {
    currentUserId,
    roster,
    roles,
    shifts,
    weekdayAssignments,
    confirmedMonths,
    expenses,
    workdayApprovals,
    expenseApprovals,
  } = stored;
  const [pickedMonth, setPickedMonth] = useState<ViewMonth | null>(null);
  const view = useMemo<ViewMonth>(
    () => pickedMonth ?? { year: clock.year, month: clock.month },
    [clock.month, clock.year, pickedMonth],
  );
  const today = useMemo<ViewMonth>(
    () => ({ year: clock.year, month: clock.month }),
    [clock.month, clock.year],
  );

  const saveError = useSyncExternalStore(
    subscribeSaveError,
    getSaveErrorSnapshot,
    getServerSaveError,
  );

  useEffect(() => {
    if (!ready) return;
    const saved = localShiftStore.save(stored);
    setSaveError(
      saved
        ? null
        : "この端末に保存できませんでした。保存できる容量を超えている可能性があります。いまの変更は、画面を閉じると消えます。領収書の写真が多いときは、管理会社へ相談してください。",
    );
  }, [ready, stored]);

  const replaceShift = useCallback(
    (dateKey: string, recipe: (current: ShiftRecord) => ShiftRecord) => {
      updateStore((current) => {
        const record = normalizeRecord(current.shifts[dateKey] ?? defaultRecord());
        return {
          ...current,
          shifts: {
            ...current.shifts,
            [dateKey]: normalizeRecord(recipe(record)),
          },
        };
      });
    },
    [],
  );

  const getShift = useCallback(
    (dateKey: string) => dayFrom(dateKey, shifts),
    [shifts],
  );

  const value = useMemo<AppContextValue>(() => {
    const members = membersFrom(roster, roles);
    const currentUser = members.find((member) => member.id === currentUserId) ?? null;
    const memberById = (id: string | null | undefined) =>
      members.find((member) => member.id === id);
    /** システム管理者と、その代理人だけが持つ権限。 */
    const hasSystemPower = (member: Member | null | undefined) =>
      Boolean(member?.systemAdmin || member?.deputySystemAdmin);

    const requireWorkDay = (dateKey: string): ActionResult | null => {
      if (garbageTypeOf(parseDateKey(dateKey)) === "off") {
        return { ok: false, reason: "この日はお休みです" };
      }
      return null;
    };
    const requireOpenMonth = (dateKey: string): ActionResult | null => {
      const date = parseDateKey(dateKey);
      if (findConfirmedMonth(confirmedMonths, date.getFullYear(), date.getMonth())) {
        return { ok: false, reason: "この月の報酬は確定済みです。担当は変更できません。" };
      }
      return null;
    };

    /** 稼働日の承認ができる人：システム管理者と理事会役員。承認する人は役員同士で決める（アプリでは決めない）。 */
    const canApproveMonth = (): ActionResult | null => {
      if (!currentUser?.systemAdmin && !currentUser?.boardOfficer) {
        return { ok: false, reason: "承認できるのはシステム管理者と理事会役員です。" };
      }
      return null;
    };

    /** 経費の承認ができる人：申請者以外の管理人（理事会役員と管理会社はできない）。 */
    const canApproveExpense = (): ActionResult | null => {
      if (!currentUser || currentUser.office || currentUser.boardOfficer) {
        return { ok: false, reason: "承認できるのは、申請者以外の管理人です。" };
      }
      return null;
    };

    return {
      ready,
      saveError,
      currentUser,
      members,
      weekdayAssignments,
      confirmedMonths,
      expenses: normalizeExpenses(expenses),
      workdayApprovals: normalizeMonthlyApprovals(workdayApprovals),
      expenseApprovals: normalizeMonthlyApprovals(expenseApprovals),
      approveWorkdays(year, month) {
        const allowed = canApproveMonth();
        if (allowed) return allowed;
        const now = freshClock();
        if (!monthHasEnded(year, month, now.year, now.month)) {
          return { ok: false, reason: "この月が終わってから承認できます。" };
        }
        if (findConfirmedMonth(confirmedMonths, year, month)) {
          return { ok: false, reason: "この月はすでに確定しています。" };
        }
        if (approvalForMonth(normalizeMonthlyApprovals(workdayApprovals), year, month)) {
          return { ok: false, reason: "この月の稼働日は、すでに承認しています。" };
        }
        updateStore((current) => ({
          ...current,
          workdayApprovals: [
            ...normalizeMonthlyApprovals(current.workdayApprovals),
            { year, month, approvedBy: currentUser?.id ?? "", approvedOn: now.dateKey },
          ],
        }));
        return success;
      },
      approveExpensesMonth(year, month) {
        const allowed = canApproveExpense();
        if (allowed) return allowed;
        if (findConfirmedMonth(confirmedMonths, year, month)) {
          return { ok: false, reason: "この月はすでに確定しています。" };
        }
        if (approvalForMonth(normalizeMonthlyApprovals(expenseApprovals), year, month)) {
          return { ok: false, reason: "この月の経費は、すでにまとめて承認しています。" };
        }
        const pending = normalizeExpenses(expenses).filter(
          (item) => item.year === year && item.month === month && item.status === "submitted",
        );
        if (pending.length === 0) {
          return { ok: false, reason: "承認する申請がありません。" };
        }
        // 自分の申請は承認できないので、まとめ承認の対象から外す。
        const approvable = pending.filter((item) => item.submittedBy !== currentUser?.id);
        if (approvable.length === 0) {
          return {
            ok: false,
            reason: "この月の未承認は、すべて自分の申請です。ほかの管理人に承認してもらってください。",
          };
        }
        const approvableIds = new Set(approvable.map((item) => item.id));
        const approvedOn = freshClock().dateKey;
        updateStore((current) => ({
          ...current,
          expenses: normalizeExpenses(current.expenses).map((item) =>
            approvableIds.has(item.id)
              ? { ...item, status: "approved", approvedBy: currentUser?.id ?? null, approvedOn }
              : item,
          ),
          expenseApprovals: [
            ...normalizeMonthlyApprovals(current.expenseApprovals),
            { year, month, approvedBy: currentUser?.id ?? "", approvedOn },
          ],
        }));
        return success;
      },
      setMyEmail(email) {
        if (!currentUser) {
          return { ok: false, reason: "先に本人を選んでください。" };
        }
        const reason = emailError(email);
        if (reason) return { ok: false, reason };
        const address = email.trim();
        updateStore((current) => ({
          ...current,
          roster: current.roster.map((entry) =>
            entry.id === currentUser.id ? { ...entry, email: address } : entry,
          ),
        }));
        return success;
      },
      confirmMonth(year, month) {
        // 稼働日の確定はシステム管理者だけ（理事会役員は承認だけ。代理人と管理者ロールもできない）。
        if (!currentUser?.systemAdmin) {
          return { ok: false, reason: "稼働日を確定できるのはシステム管理者です。" };
        }
        const now = freshClock();
        if (!monthHasEnded(year, month, now.year, now.month)) {
          return { ok: false, reason: "この月が終わってから確定できます。" };
        }
        if (findConfirmedMonth(confirmedMonths, year, month)) {
          return { ok: false, reason: "この月の報酬は、すでに確定しています。" };
        }
        // 承認が先、確定が後。承認前に確定すると承認報酬（3,000円）が付けられなくなる。
        if (!approvalForMonth(normalizeMonthlyApprovals(workdayApprovals), year, month)) {
          return {
            ok: false,
            reason:
              "まだ稼働日の承認が済んでいません。理事会役員（またはシステム管理者）が承認してから確定してください。",
          };
        }
        // 確定後は立て替えを承認できない。未承認が残ったまま確定すると、給与にも入らない。
        const pendingExpenses = normalizeExpenses(expenses).filter(
          (item) => item.year === year && item.month === month && item.status === "submitted",
        );
        if (pendingExpenses.length > 0) {
          return {
            ok: false,
            reason: `未承認の立て替えが${pendingExpenses.length}件あります。承認してから確定してください。`,
          };
        }
        const days = daysInMonth(year, month).map((date) => dayFrom(toDateKey(date), shifts));
        // 確定した時点の承認報酬を、確定の記録に残す（稼働日の承認ボタンを押した人に1件3,000円。経費の承認に報酬はない）。
        const approverRewards = approvalRewardsForMonth(
          normalizeMonthlyApprovals(workdayApprovals),
          year,
          month,
        );
        const snapshot = buildConfirmedMonth(
          year,
          month,
          now.dateKey,
          days,
          members.filter((member) => !member.office && !member.boardOfficer),
          approverRewards,
          // 確定した時点の立替経費を記録に残す。給与CSVはここから出す。
          reimbursementTotals(normalizeExpenses(expenses), year, month),
        );
        updateStore((current) => ({
          ...current,
          confirmedMonths: [
            ...current.confirmedMonths.filter((item) => item.year !== year || item.month !== month),
            snapshot,
          ],
        }));
        return success;
      },
      isMonthConfirmed(year, month) {
        return Boolean(findConfirmedMonth(confirmedMonths, year, month));
      },
      setMemberRole(memberId, role) {
        if (!hasSystemPower(currentUser)) {
          return { ok: false, reason: "役割を変えられるのはシステム管理者と代理人です。" };
        }
        const target = memberById(memberId);
        if (!target) {
          return { ok: false, reason: "メンバーが見つかりません。" };
        }
        if (target.office) {
          return { ok: false, reason: "管理会社の担当は、管理者にできません。" };
        }
        if (role === "admin") {
          const adminCount = members.filter((member) => member.role === "admin").length;
          const alreadyAdmin = members.some(
            (member) => member.id === memberId && member.role === "admin",
          );
          if (!alreadyAdmin && adminCount >= ADMIN_LIMIT) {
            return {
              ok: false,
              reason: "管理者は2人までです。先にどちらかを管理人に戻してください。",
            };
          }
        }
        updateStore((current) => ({
          ...current,
          roles: { ...current.roles, [memberId]: role },
        }));
        return success;
      },
      addMember(room, name) {
        if (!currentUser) {
          return { ok: false, reason: "先に本人を選んでください。" };
        }
        const reason = profileError({ room, name }, roster);
        if (reason) return { ok: false, reason };
        const id = `member-${crypto.randomUUID()}`;
        updateStore((current) => ({
          ...current,
          roster: [
            ...current.roster,
            {
              id,
              room: room.trim(),
              name: name.trim(),
              email: "",
              systemAdmin: false,
              deputySystemAdmin: false,
              boardOfficer: false,
              office: false,
            },
          ],
          roles: { ...current.roles, [id]: "resident" },
        }));
        return success;
      },
      updateMember(memberId, edits) {
        if (!currentUser) {
          return { ok: false, reason: "先に本人を選んでください。" };
        }
        const target = memberById(memberId);
        if (!target) {
          return { ok: false, reason: "メンバーが見つかりません。" };
        }
        // 理事会役員は部屋「理事会」を3人で使うので、役員同士の重複はよい。
        // ただし管理人（役員以外）と同じ部屋番号にしたときだけ重複エラーにする。
        if (
          target.boardOfficer &&
          roster.some(
            (entry) =>
              entry.id !== memberId &&
              !entry.boardOfficer &&
              entry.room === edits.room.trim(),
          )
        ) {
          return { ok: false, reason: "その部屋はすでに登録されています。" };
        }
        const reason = profileError(edits, roster, memberId, target.boardOfficer);
        if (reason) return { ok: false, reason };
        updateStore((current) => ({
          ...current,
          roster: current.roster.map((entry) =>
            entry.id === memberId
              ? {
                  ...entry,
                  room: edits.room.trim(),
                  name: edits.name.trim(),
                }
              : entry,
          ),
        }));
        return success;
      },
      setDeputy(memberId) {
        if (!currentUser?.systemAdmin) {
          return { ok: false, reason: "システム管理代理人を決められるのはシステム管理者です。" };
        }
        if (memberId) {
          const target = memberById(memberId);
          if (!target) return { ok: false, reason: "メンバーが見つかりません。" };
          if (target.office) {
            return { ok: false, reason: "管理会社の担当は、代理人にはできません。" };
          }
          if (target.boardOfficer) {
            return { ok: false, reason: "理事会役員は、管理人ではないため代理人にはできません。" };
          }
          if (target.systemAdmin) {
            return { ok: false, reason: "システム管理者は、すでに管理者です。" };
          }
        }
        updateStore((current) => ({
          ...current,
          roster: current.roster.map((entry) => ({
            ...entry,
            deputySystemAdmin: entry.id === memberId,
          })),
        }));
        return success;
      },
      submitExpense(input) {
        if (!currentUser) {
          return { ok: false, reason: "先に本人を選んでください。" };
        }
        if (currentUser.office) {
          return { ok: false, reason: "管理会社の担当は、立て替えを申請できません。" };
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || Number.isNaN(new Date(`${input.date}T00:00:00`).getTime())) {
          return { ok: false, reason: "日付を入れてください。" };
        }
        const item = input.item.trim();
        if (!item) return { ok: false, reason: "品目・内容を入れてください。" };
        if (item.length > 60) return { ok: false, reason: "品目・内容は60文字までです。" };
        if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > 999999) {
          return { ok: false, reason: "金額は1円から999,999円までの数字で入れてください。" };
        }
        if (!input.receipt.startsWith("data:image/")) {
          return { ok: false, reason: "領収書の写真を付けてください。" };
        }
        const date = new Date(`${input.date}T00:00:00`);
        // 確定した月の立て替えは、あとから申請できない（確定の記録とずれるため）。
        if (findConfirmedMonth(confirmedMonths, date.getFullYear(), date.getMonth())) {
          return {
            ok: false,
            reason: "この月はすでに確定しています。立て替えは申請できません。",
          };
        }
        const expense: Expense = {
          id: `expense-${crypto.randomUUID()}`,
          date: input.date,
          year: date.getFullYear(),
          month: date.getMonth(),
          item,
          amount: input.amount,
          receipt: input.receipt,
          submittedBy: currentUser.id,
          submittedOn: freshClock().dateKey,
          status: "submitted",
          approvedBy: null,
          approvedOn: null,
          settledBy: null,
          settledOn: null,
        };
        // 試作版の容量チェック：申請を足した保存データ全体の大きさで判定し、
        // 保存できる大きさを超える申請は受け付けない。
        const candidateSize = JSON.stringify({
          version: 1,
          currentUserId,
          roster,
          roles,
          weekdayAssignments,
          confirmedMonths,
          shifts,
          expenses: [...normalizeExpenses(expenses), expense],
          workdayApprovals,
          expenseApprovals,
        }).length;
        if (candidateSize > LOCAL_STORAGE_BUDGET) {
          return {
            ok: false,
            reason:
              "保存できる容量を超えそうです。写真を小さくして、もう一度試してください。古い領収書の写真は、管理会社へ相談してください。",
          };
        }
        updateStore((current) => ({
          ...current,
          expenses: [...normalizeExpenses(current.expenses), expense],
        }));
        return success;
      },
      approveExpense(expenseId) {
        const expense = normalizeExpenses(expenses).find((item) => item.id === expenseId);
        if (!expense) return { ok: false, reason: "申請が見つかりません。" };
        if (expense.status !== "submitted") {
          return { ok: false, reason: "この申請は、すでに承認済みか精算済みです。" };
        }
        const allowed = canApproveExpense();
        if (allowed) return allowed;
        if (findConfirmedMonth(confirmedMonths, expense.year, expense.month)) {
          return { ok: false, reason: "この月はすでに確定しています。承認はできません。" };
        }
        if (expense.submittedBy === currentUser?.id) {
          return { ok: false, reason: "自分の申請は承認できません。ほかの管理人に承認してもらってください。" };
        }
        const approvedOn = freshClock().dateKey;
        updateStore((current) => ({
          ...current,
          expenses: normalizeExpenses(current.expenses).map((item) =>
            item.id === expenseId
              ? { ...item, status: "approved", approvedBy: currentUser?.id ?? null, approvedOn }
              : item,
          ),
        }));
        return success;
      },
      settleExpense(expenseId) {
        if (!currentUser?.systemAdmin) {
          return { ok: false, reason: "精算済みにできるのはシステム管理者です。" };
        }
        const expense = normalizeExpenses(expenses).find((item) => item.id === expenseId);
        if (!expense) return { ok: false, reason: "申請が見つかりません。" };
        if (expense.status !== "approved") {
          return { ok: false, reason: "承認済みのものだけ、精算済みにできます。" };
        }
        updateStore((current) => ({
          ...current,
          expenses: normalizeExpenses(current.expenses).map((item) =>
            item.id === expenseId
              ? { ...item, status: "settled", settledBy: currentUser?.id ?? null, settledOn: freshClock().dateKey }
              : item,
          ),
        }));
        return success;
      },
      removeMember(memberId) {
        if (!hasSystemPower(currentUser)) {
          return { ok: false, reason: "管理人を削除できるのはシステム管理者と代理人です。" };
        }
        const member = memberById(memberId);
        if (!member) return { ok: false, reason: "メンバーが見つかりません。" };
        if (member.systemAdmin) return { ok: false, reason: "システム管理者は削除できません。" };
        if (member.deputySystemAdmin && !currentUser?.systemAdmin) {
          return { ok: false, reason: "システム管理代理人は、システム管理者だけが削除できます。" };
        }
        if (member.office) return { ok: false, reason: "管理会社の担当は削除できません。" };
        if (member.boardOfficer) {
          return { ok: false, reason: "理事会役員は削除できません。名前と部屋は「編集」で直してください。" };
        }
        updateStore((current) => {
          const roles = { ...current.roles };
          delete roles[memberId];
          return {
            ...current,
            roster: current.roster.filter((entry) => entry.id !== memberId),
            roles,
            weekdayAssignments: current.weekdayAssignments.filter(
              (item) => item.memberId !== memberId,
            ),
            shifts: dropAssignees(
              current.shifts,
              (id) => id === memberId,
              current.confirmedMonths,
            ),
          };
        });
        return success;
      },
      view,
      today,
      todayKey: clock.dateKey,
      login(passphrase, memberId) {
        if (passphrase.trim() !== PASSPHRASE) {
          return { ok: false, reason: "合言葉が違います。もう一度入力してください。" };
        }
        if (!memberById(memberId)) {
          return { ok: false, reason: "メンバーが見つかりません。" };
        }
        updateStore((current) => ({ ...current, currentUserId: memberId }));
        return success;
      },
      switchUser(memberId) {
        if (!memberById(memberId)) return;
        updateStore((current) => ({ ...current, currentUserId: memberId }));
      },
      shiftMonth(delta) {
        setPickedMonth(addMonths(view.year, view.month, delta));
      },
      goToThisMonth() {
        const now = new Date();
        setPickedMonth({ year: now.getFullYear(), month: now.getMonth() });
      },
      resetDemo() {
        updateStore((current) => {
          const ids = new Set(current.roster.map((entry) => entry.id));
          const seeded = dropAssignees(seedShifts(), (id) => !ids.has(id), current.confirmedMonths);
          for (const [dateKey, record] of Object.entries(current.shifts)) {
            const date = parseDateKey(dateKey);
            if (findConfirmedMonth(current.confirmedMonths, date.getFullYear(), date.getMonth())) {
              seeded[dateKey] = record;
            }
          }
          // 曜日担当の記録も空に戻す（確定済みの月の担当は上のとおり残る）。
          return { ...current, shifts: seeded, weekdayAssignments: [] };
        });
      },
      shiftsForMonth(year, month) {
        return daysInMonth(year, month).map((date) => dayFrom(toDateKey(date), shifts));
      },
      getShift,
      previousHandover(dateKey) {
        const previous = previousWorkDay(parseDateKey(dateKey));
        if (!previous) return null;
        const shift = dayFrom(toDateKey(previous), shifts);
        if (!shift.handover) return null;
        const names = shift.slots
          .map((slot) => memberById(slot.assigneeId))
          .filter((member) => member !== undefined)
          .map((member) => `${member.room} ${member.name}`)
          .join("、");
        return { label: formatLongDate(previous), text: shift.handover, names };
      },
      claim(dateKey, slotIndex) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!currentUser) return { ok: false, reason: "先に本人を選んでください。" };
        if (currentUser.office) {
          return { ok: false, reason: "管理会社の担当は、担当に入れません。" };
        }
        if (currentUser.boardOfficer) {
          return { ok: false, reason: "理事会役員は、管理人ではないため担当に入れません。" };
        }
        const day = dayFrom(dateKey, shifts);
        if (day.slots.some((slot) => slot.assigneeId === currentUser.id)) {
          return { ok: false, reason: "この日は、すでに担当に入っています。" };
        }
        const slot = day.slots[slotIndex];
        if (!slot || (slot.assigneeId && !slot.seekingReplacement)) {
          return { ok: false, reason: "この枠はすでに埋まっています。" };
        }
        replaceShift(dateKey, (record) => ({
          ...record,
          slots: record.slots.map((item, index) =>
            index === slotIndex
              ? { assigneeId: currentUser.id, seekingReplacement: false }
              : item,
          ),
        }));
        return success;
      },
      toggleReplacement(dateKey, slotIndex) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!currentUser) return { ok: false, reason: "先に本人を選んでください。" };
        const slot = dayFrom(dateKey, shifts).slots[slotIndex];
        if (!slot || slot.assigneeId !== currentUser.id) {
          return { ok: false, reason: "自分の担当だけ、交代を募集できます。" };
        }
        replaceShift(dateKey, (record) => ({
          ...record,
          slots: record.slots.map((item, index) =>
            index === slotIndex
              ? { ...item, seekingReplacement: !item.seekingReplacement }
              : item,
          ),
        }));
        return success;
      },
      setHandover(dateKey, text) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!currentUser) return { ok: false, reason: "先に本人を選んでください。" };
        const mine = dayFrom(dateKey, shifts).slots.some(
          (slot) => slot.assigneeId === currentUser.id,
        );
        if (!mine) {
          return { ok: false, reason: "担当が決まっている日だけ、申し送りを書けます。" };
        }
        replaceShift(dateKey, (record) => ({ ...record, handover: text.trim() }));
        return success;
      },
      setNote(dateKey, text) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!isManagerUser(currentUser)) {
          return { ok: false, reason: "備考を直せるのは管理人です。理事会役員と管理会社の担当は直せません。" };
        }
        replaceShift(dateKey, (record) => ({ ...record, note: text.trim() }));
        return success;
      },
      setAfternoonAttendance(dateKey, value) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!isManagerUser(currentUser)) {
          return { ok: false, reason: "立会いを付けられるのは管理人です。理事会役員と管理会社の担当は付けられません。" };
        }
        replaceShift(dateKey, (record) => ({
          ...record,
          afternoonAttendance: value,
        }));
        return success;
      },
      setCapacity(dateKey, capacity) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!currentUser) return { ok: false, reason: "先に本人を選んでください。" };
        if (!currentUser.systemAdmin && currentUser.office) {
          return { ok: false, reason: "管理会社の担当は、人数を変えられません。" };
        }
        if (!currentUser.systemAdmin && currentUser.boardOfficer) {
          return { ok: false, reason: "理事会役員は、人数を変えられません。" };
        }
        const day = dayFrom(dateKey, shifts);
        if (capacity === 1 && day.slots[1]?.assigneeId) {
          return {
            ok: false,
            reason: "2枠目に担当者がいるため、1名には戻せません。先に2枠目を空き枠にしてください。",
          };
        }
        replaceShift(dateKey, (record) => {
          if (capacity === 2) {
            return {
              ...record,
              capacity: 2,
              slots:
                record.slots.length >= 2
                  ? record.slots.slice(0, 2)
                  : [...record.slots, { assigneeId: null, seekingReplacement: false }],
            };
          }
          return {
            ...record,
            capacity: 1,
            slots: [record.slots[0] ?? { assigneeId: null, seekingReplacement: false }],
          };
        });
        return success;
      },
      setWeekdayAssignments(year, month, assignments) {
        if (!currentUser) {
          return { ok: false, reason: "先に本人を選んでください。" };
        }
        if (findConfirmedMonth(confirmedMonths, year, month)) {
          return { ok: false, reason: "この月の報酬は確定済みです。曜日担当は変更できません。" };
        }
        const nextAssignments: WeekdayAssignment[] = [];
        for (const item of assignments) {
          if (!WORK_WEEKDAYS.includes(item.weekday)) continue;
          if (!item.memberId) continue;
          const target = memberById(item.memberId);
          if (!target || target.office || target.boardOfficer) continue;
          nextAssignments.push({
            year,
            month,
            weekday: item.weekday,
            memberId: item.memberId,
          });
        }
        updateStore((current) => {
          const kept = current.weekdayAssignments.filter(
            (item) => item.year !== year || item.month !== month,
          );
          const merged = [...kept, ...nextAssignments];
          return {
            ...current,
            weekdayAssignments: merged,
            shifts: applyWeekdayAssignments(current.shifts, merged, year, month),
          };
        });
        return success;
      },
      assign(dateKey, slotIndex, memberId) {
        const blocked = requireWorkDay(dateKey) ?? requireOpenMonth(dateKey);
        if (blocked) return blocked;
        if (!isManagerUser(currentUser)) {
          return { ok: false, reason: "代理で入れられるのは管理人です。理事会役員と管理会社の担当は入れられません。" };
        }
        const day = dayFrom(dateKey, shifts);
        if (!day.slots[slotIndex]) return { ok: false, reason: "その枠はありません。" };
        if (memberId && memberById(memberId)?.office) {
          return { ok: false, reason: "管理会社の担当は、担当に入れません。" };
        }
        if (memberId && memberById(memberId)?.boardOfficer) {
          return { ok: false, reason: "理事会役員は、管理人ではないため担当に入れません。" };
        }
        if (
          memberId &&
          day.slots.some((slot, index) => index !== slotIndex && slot.assigneeId === memberId)
        ) {
          return { ok: false, reason: "同じ人を、同じ日の2枠に入れることはできません。" };
        }
        replaceShift(dateKey, (record) => ({
          ...record,
          slots: record.slots.map((slot, index) =>
            index === slotIndex ? { assigneeId: memberId, seekingReplacement: false } : slot,
          ),
        }));
        return success;
      },
    };
  }, [
    weekdayAssignments,
    confirmedMonths,
    expenses,
    workdayApprovals,
    expenseApprovals,
    clock.dateKey,
    currentUserId,
    getShift,
    ready,
    replaceShift,
    saveError,
    roles,
    roster,
    shifts,
    today,
    view,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp は AppProvider の内側で使ってください。");
  return context;
}
