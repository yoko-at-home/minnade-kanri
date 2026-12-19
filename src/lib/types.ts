import type {
  ApprovalReward,
  Expense,
  MonthlyApproval,
  ReimbursementTotal,
} from "@/lib/expenses";

export type { ApprovalReward, Expense, ExpenseStatus, MonthlyApproval } from "@/lib/expenses";

export type Role = "resident" | "admin";

/** 部屋と名前。役割（管理者かどうか）は別に保存する。口座情報はアプリでは管理しない。 */
export type MemberProfile = {
  id: string;
  room: string;
  name: string;
  /** 承認のメールの宛先。自分で設定で登録する。空のときは未登録。 */
  email: string;
  /** 役割の変更と管理人の削除ができる人。管理人の追加では付かない。 */
  systemAdmin: boolean;
  /** システム管理代理人。システム管理者と同じ権限を持つのは1名だけ。 */
  deputySystemAdmin: boolean;
  /** 理事会役員。稼働日の承認だけができる（確定はできない。経費の承認はしない）。 */
  boardOfficer: boolean;
  /** 管理会社の担当。CSVのダウンロードだけができ、担当には入らない。 */
  office: boolean;
};

export type Member = MemberProfile & {
  role: Role;
};

export type GarbageType =
  | "burnable"
  | "plastic"
  | "pet"
  | "recycle"
  | "nonburnable"
  | "off";

export type ShiftSlot = {
  assigneeId: string | null;
  seekingReplacement: boolean;
};

/** 1日1枠が基本。台風の翌日など必要な日は、誰でも2枠（複数名体制）にできる。 */
export type ShiftRecord = {
  capacity: 1 | 2;
  note: string;
  handover: string;
  /** 午後の立会いあり。その日の担当者に＋5,000円。清掃は簡略化する。 */
  afternoonAttendance: boolean;
  slots: ShiftSlot[];
};

export type ShiftDay = ShiftRecord & {
  date: string;
  garbageType: GarbageType;
};

/** 月替わりの曜日担当。ある月の火〜土の各曜日に担当者を1人決める。 */
export type WeekdayAssignment = {
  year: number;
  month: number;
  /** 2=火曜 … 6=土曜 */
  weekday: 2 | 3 | 4 | 5 | 6;
  memberId: string;
};

/** 報酬確定の時点の、部屋ごとの金額。 */
export type ConfirmedRewardRow = {
  memberId: string;
  room: string;
  name: string;
  count: number;
  /** 午後の立会いがあった回数。 */
  afternoonCount: number;
  /** 午後の立会いの加算（＋5,000円×回数）。 */
  afternoonBonus: number;
  pay: number;
  adminAtConfirm: boolean;
};

/** 月末に確定した月。担当と報酬は、この記録をあとから変えない。 */
export type ConfirmedMonth = {
  year: number;
  month: number;
  confirmedOn: string;
  rows: ConfirmedRewardRow[];
  totalSlots: number;
  filledSlots: number;
  openSlots: number;
  seekingSlots: number;
  confirmedPay: number;
  potentialPay: number;
  /** 確定した時点の承認報酬（稼働日の承認ボタンを押した人に1件3,000円）。 */
  approverRewards: ApprovalReward[];
  /**
   * 確定した時点の立替経費（承認済み・精算済みを申請者ごとに合計したもの）。
   * 給与CSVの立替経費・支払い合計はここから出す。
   * この記録が無い旧データは、現在の一覧から出す（フォールバック）。
   */
  reimbursements?: ReimbursementTotal[];
};

export type StoredState = {
  version: 1;
  currentUserId: string | null;
  /** 管理人の部屋と名前。未保存のときは初期の管理人と管理会社。 */
  roster: MemberProfile[];
  /** メンバーIDごとの役割。無い人は管理人として扱う。 */
  roles: Record<string, Role>;
  /** 月ごとの曜日担当。未保存のときは、まだ決まっていない。 */
  weekdayAssignments: WeekdayAssignment[];
  /** 報酬を確定した月。未保存のときは、まだ確定していない。 */
  confirmedMonths: ConfirmedMonth[];
  shifts: Record<string, ShiftRecord>;
  /** 立て替え経費の申請。未保存のときは、まだ申請がない。 */
  expenses: Expense[];
  /** 月ごとの稼働日の承認。未保存のときは、まだ承認がない。 */
  workdayApprovals: MonthlyApproval[];
  /** 月ごとの経費のまとめ承認。未保存のときは、まだ承認がない。 */
  expenseApprovals: MonthlyApproval[];
};

export type ActionResult =
  | { ok: true }
  | { ok: false; reason: string };
