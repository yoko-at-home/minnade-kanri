/** 立て替え経費（issue #2）。申請 → 承認 → 精算の流れ。 */
export type ExpenseStatus = "submitted" | "approved" | "settled";

export type Expense = {
  id: string;
  /** 立て替えた日（YYYY-MM-DD）。 */
  date: string;
  year: number;
  /** 0=1月 … 11=12月 */
  month: number;
  /** 品目・内容。 */
  item: string;
  amount: number;
  /** 領収書の写真。小さくしたJPEGのデータURL。 */
  receipt: string;
  submittedBy: string;
  submittedOn: string;
  status: ExpenseStatus;
  approvedBy: string | null;
  approvedOn: string | null;
  settledBy: string | null;
  settledOn: string | null;
};

/** 月ごとの承認の記録（稼働日の承認と、経費のまとめ承認で使う）。 */
export type MonthlyApproval = {
  year: number;
  month: number;
  approvedBy: string;
  approvedOn: string;
};

export function normalizeMonthlyApprovals(value: unknown): MonthlyApproval[] {
  if (!Array.isArray(value)) return [];
  const result: MonthlyApproval[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<MonthlyApproval>;
    if (
      typeof record.year !== "number" ||
      typeof record.month !== "number" ||
      typeof record.approvedBy !== "string" ||
      !record.approvedBy ||
      typeof record.approvedOn !== "string" ||
      !record.approvedOn
    ) {
      continue;
    }
    const key = `${record.year}-${record.month}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      year: record.year,
      month: record.month,
      approvedBy: record.approvedBy,
      approvedOn: record.approvedOn,
    });
  }
  return result;
}

export function approvalForMonth(
  approvals: readonly MonthlyApproval[],
  year: number,
  month: number,
): MonthlyApproval | undefined {
  return approvals.find((item) => item.year === year && item.month === month);
}

/** 承認1件につき付く報酬（月額ではなく、承認ボタン1回分）。 */
export const APPROVAL_REWARD = 3000;

/** 承認報酬：稼働日の承認ボタンを押した人に付く。経費の承認に報酬はない。 */
export type ApprovalRewardKind = "workday";
export type ApprovalReward = {
  memberId: string;
  kind: ApprovalRewardKind;
  amount: number;
};

/** その月の承認報酬の一覧（稼働日の承認だけ）。承認記録に紐づけるため、承認は月1回で重複しない。 */
export function approvalRewardsForMonth(
  workdayApprovals: readonly MonthlyApproval[],
  year: number,
  month: number,
): ApprovalReward[] {
  const rewards: ApprovalReward[] = [];
  const workday = approvalForMonth(workdayApprovals, year, month);
  if (workday) {
    rewards.push({ memberId: workday.approvedBy, kind: "workday", amount: APPROVAL_REWARD });
  }
  return rewards;
}

export function normalizeApprovalRewards(value: unknown): ApprovalReward[] {
  if (!Array.isArray(value)) return [];
  const result: ApprovalReward[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<ApprovalReward>;
    // 昔の保存データに残っている経費の承認報酬（kind: "expense"）は、読み込み時に無視する。
    if (
      typeof record.memberId !== "string" ||
      !record.memberId ||
      record.kind !== "workday" ||
      typeof record.amount !== "number" ||
      !Number.isFinite(record.amount) ||
      record.amount < 0
    ) {
      continue;
    }
    result.push({ memberId: record.memberId, kind: record.kind, amount: record.amount });
  }
  return result;
}

export function expenseStatusLabel(status: ExpenseStatus): string {
  if (status === "approved") return "承認済み";
  if (status === "settled") return "精算済み";
  return "未承認";
}

/** localStorage に保存できるおおよその上限（文字数）。写真を入れると膨らむため、余裕を見る。 */
export const LOCAL_STORAGE_BUDGET = 4_500_000;

function isExpense(value: unknown): value is Expense {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<Expense>;
  return (
    typeof record.id === "string" &&
    record.id.trim().length > 0 &&
    typeof record.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
    typeof record.item === "string" &&
    typeof record.amount === "number" &&
    Number.isFinite(record.amount) &&
    typeof record.receipt === "string" &&
    typeof record.submittedBy === "string"
  );
}

function normalizeExpense(value: Expense): Expense {
  const date = new Date(`${value.date}T00:00:00`);
  const year = Number.isNaN(date.getTime()) ? 0 : date.getFullYear();
  const month = Number.isNaN(date.getTime()) ? 0 : date.getMonth();
  const status: ExpenseStatus =
    value.status === "approved" || value.status === "settled" ? value.status : "submitted";
  return {
    id: value.id.trim(),
    date: value.date,
    year,
    month,
    item: value.item.trim().slice(0, 60),
    amount: Math.max(0, Math.floor(value.amount)),
    receipt: value.receipt,
    submittedBy: value.submittedBy,
    submittedOn: typeof value.submittedOn === "string" ? value.submittedOn : value.date,
    status,
    approvedBy: typeof value.approvedBy === "string" ? value.approvedBy : null,
    approvedOn: typeof value.approvedOn === "string" ? value.approvedOn : null,
    settledBy: typeof value.settledBy === "string" ? value.settledBy : null,
    settledOn: typeof value.settledOn === "string" ? value.settledOn : null,
  };
}

export function normalizeExpenses(value: unknown): Expense[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isExpense).map(normalizeExpense);
}

function expenseCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

function expenseDateLabel(date: string): string {
  const [year, month, day] = date.split("-");
  return `${Number(year)}年${Number(month)}月${Number(day)}日`;
}

/** 表示中の月の立て替え経費。給与のCSVとは別。Excelで開けるよう、呼び出し側でBOMを付ける。 */
export function expenseCsv(
  year: number,
  month: number,
  expenses: Expense[],
  members: readonly { id: string; room: string; name: string }[],
): string {
  const monthExpenses = expenses
    .filter((expense) => expense.year === year && expense.month === month)
    .slice()
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const nameOf = (memberId: string | null) => {
    if (!memberId) return "";
    const member = members.find((entry) => entry.id === memberId);
    return member ? `${member.room} ${member.name}` : "削除された管理人";
  };
  const dateOf = (dateKey: string | null) =>
    dateKey ? expenseDateLabel(dateKey) : "";
  const rows = monthExpenses.map((expense) => [
    expenseDateLabel(expense.date),
    nameOf(expense.submittedBy),
    expense.item,
    String(expense.amount),
    expenseStatusLabel(expense.status),
    nameOf(expense.approvedBy),
    dateOf(expense.approvedOn),
    nameOf(expense.settledBy),
    dateOf(expense.settledOn),
  ]);
  const totalOf = (status?: ExpenseStatus) =>
    monthExpenses
      .filter((expense) => !status || expense.status === status)
      .reduce((sum, expense) => sum + expense.amount, 0);
  const monthLabel = `${year}年${month + 1}月`;
  const lines = [
    ["対象月", monthLabel, "", "", "", "", "", "", ""],
    ["日付", "申請者", "品目・内容", "金額", "状態", "承認者", "承認日", "精算者", "精算日"],
    ...rows,
    ["合計", "", "", String(totalOf()), "", "", "", "", ""],
    ["承認済み合計", "", "", String(totalOf("approved")), "", "", "", "", ""],
    ["精算済み合計", "", "", String(totalOf("settled")), "", "", "", "", ""],
    ["未精算合計", "", "", String(totalOf() - totalOf("settled")), "", "", "", "", ""],
  ];
  return lines.map((line) => line.map(expenseCsvCell).join(",")).join("\r\n");
}

/** その月に承認された立て替え（承認済みと精算済み）。未承認は支払いに入れない。 */
export type ReimbursementTotal = { memberId: string; amount: number };

export function reimbursementTotals(
  expenses: readonly Expense[],
  year: number,
  month: number,
): ReimbursementTotal[] {
  const sums = new Map<string, number>();
  for (const expense of expenses) {
    if (expense.year !== year || expense.month !== month) continue;
    if (expense.status !== "approved" && expense.status !== "settled") continue;
    sums.set(expense.submittedBy, (sums.get(expense.submittedBy) ?? 0) + expense.amount);
  }
  return [...sums.entries()].map(([memberId, amount]) => ({ memberId, amount }));
}

export function expenseCsvFilename(year: number, month: number): string {
  const monthNumber = String(month + 1).padStart(2, "0");
  return `経費-${year}-${monthNumber}.csv`;
}

/**
 * 領収書の写真を小さくしてJPEGのデータURLにする。
 * 試作版はサーバーの保存場所がないため、この端末の localStorage に入れる。
 */
export async function downscaleReceipt(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("写真のファイルを選んでください。");
  }
  const bitmap = await createImageBitmap(file);
  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("写真を小さくできませんでした。");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.8),
  );
  if (!blob) throw new Error("写真を小さくできませんでした。");
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("写真を読み込めませんでした。"));
    reader.readAsDataURL(blob);
  });
}
