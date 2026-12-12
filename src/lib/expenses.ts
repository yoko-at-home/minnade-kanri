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

/** 月ごとの立て替え承認担当（理事会役員1名）。 */
export type MonthlyApprover = {
  year: number;
  month: number;
  memberId: string;
};

/** 立て替え承認担当者の報酬（月額）。その月の承認担当が決まっている月だけ、月の合計に含める。 */
export const APPROVER_PAY = 3000;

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

export function normalizeMonthlyApprovers(value: unknown): MonthlyApprover[] {
  if (!Array.isArray(value)) return [];
  const result: MonthlyApprover[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<MonthlyApprover>;
    if (
      typeof record.year !== "number" ||
      typeof record.month !== "number" ||
      typeof record.memberId !== "string" ||
      !record.memberId
    ) {
      continue;
    }
    const key = `${record.year}-${record.month}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ year: record.year, month: record.month, memberId: record.memberId });
  }
  return result;
}

export function approverForMonth(
  approvers: readonly MonthlyApprover[],
  year: number,
  month: number,
): MonthlyApprover | undefined {
  return approvers.find((item) => item.year === year && item.month === month);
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
