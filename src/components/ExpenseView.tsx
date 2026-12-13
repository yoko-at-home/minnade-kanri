"use client";

import { ExpenseSection } from "@/components/ExpenseSection";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { useApp } from "@/context/AppContext";
import { expenseCsv, expenseCsvFilename } from "@/lib/expenses";
import type { Expense } from "@/lib/expenses";

/** 立て替え経費の画面（issue #2）。労働報酬の集計とは別のタブ。 */
export function ExpenseView() {
  const { currentUser, members, view, expenses } = useApp();
  const office = Boolean(currentUser?.office);

  return (
    <div className="flex flex-col gap-4">
      <MonthSwitcher />
      <p className="text-base leading-relaxed text-stone-700">
        管理人が立て替えた経費の申請と承認をする画面です。労働報酬とは別です。
      </p>
      {office ? (
        <p className="rounded-2xl bg-white px-4 py-6 text-lg leading-relaxed text-stone-800">
          管理会社の担当は、経費の申請・承認はできません。承認された立て替えは、精算のときに管理会社へ連絡します。
        </p>
      ) : (
        <>
          <button
            type="button"
            className="min-h-14 rounded-2xl border-2 border-[#b7cbe4] bg-white text-lg font-bold text-[#4a6890]"
            onClick={() => downloadExpenses(view.year, view.month, expenses, members)}
          >
            この月の経費をCSVでダウンロード
          </button>
          <p className="text-base leading-relaxed text-stone-700">
            日付、申請者、品目・内容、金額、状態、承認者と承認日、精算者と精算日が入ります。給与のCSVとは別です。
          </p>
          <ExpenseSection />
        </>
      )}
    </div>
  );
}

function downloadExpenses(
  year: number,
  month: number,
  expenses: Expense[],
  members: { id: string; room: string; name: string }[],
) {
  const csv = `\uFEFF${expenseCsv(year, month, expenses, members)}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = expenseCsvFilename(year, month);
  link.click();
  URL.revokeObjectURL(url);
}
