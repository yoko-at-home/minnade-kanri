"use client";

import { useState } from "react";
import { ExpenseSection } from "@/components/ExpenseSection";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { useApp } from "@/context/AppContext";
import { approvalForMonth, expenseCsv, expenseCsvFilename } from "@/lib/expenses";
import { approvalRecipients, displayName } from "@/lib/members";
import { formatLongDate, monthTitle, parseDateKey } from "@/lib/schedule";
import type { Expense } from "@/lib/expenses";

/** 立て替え経費の画面（issue #2）。労働報酬の報酬集計とは別のタブ。 */
export function ExpenseView() {
  const { currentUser, members, view, expenses } = useApp();
  const office = Boolean(currentUser?.office);

  return (
    <div className="flex flex-col gap-4">
      <MonthSwitcher />
      <h2 className="text-2xl font-bold text-stone-950">経費精算</h2>
      <p className="text-base leading-relaxed text-stone-700">
        管理人が立て替えた経費の申請と承認をする画面です。労働報酬とは別です。
      </p>
      {office ? null : <ExpenseApprovalSection />}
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

/** その月の立て替えをまとめて承認する（経費精算タブ）。1件ずつの承認もできる。 */
function ExpenseApprovalSection() {
  const {
    currentUser,
    members,
    view,
    expenses,
    expenseApprovals,
    monthlyApprovers,
    approveExpensesMonth,
  } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const approval = approvalForMonth(expenseApprovals, view.year, view.month);
  const approver = monthlyApprovers.find(
    (entry) => entry.year === view.year && entry.month === view.month,
  );
  const approverMember = approver
    ? members.find((member) => member.id === approver.memberId)
    : undefined;
  const approvedBy = approval
    ? members.find((member) => member.id === approval.approvedBy)
    : undefined;
  const pendingCount = expenses.filter(
    (expense) =>
      expense.year === view.year && expense.month === view.month && expense.status === "submitted",
  ).length;
  const recipients = approvalRecipients(members);
  const canApprove = Boolean(currentUser?.systemAdmin || currentUser?.boardOfficer) && !approval;

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">
        経費の承認（{monthTitle(view.year, view.month)}）
      </h3>
      <p className="text-base leading-relaxed text-stone-700">
        月末に、理事会役員がこの月の立て替えを確認して承認します。承認すると、管理会社と三役にメールを送ります。自動で送るのは、バックエンドを入れてからになります。
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        今月の承認担当：
        {approverMember ? displayName(approverMember) : "決まっていません（理事会役員の誰でも承認できます）"}
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        送り先：
        {recipients.map((entry) => `${entry.label}（${entry.email || "メールアドレス未登録"}）`).join("、")}
      </p>
      {approval ? (
        <p className="text-base font-bold text-[#2a5646]" role="status">
          {monthTitle(view.year, view.month)}分は
          {approvedBy ? displayName(approvedBy) : "削除された住人"}さんが
          {approval.approvedOn
            ? formatLongDate(parseDateKey(approval.approvedOn))
            : ""}
          にまとめて承認しました。
        </p>
      ) : canApprove ? (
        <>
          <button
            type="button"
            disabled={pendingCount === 0}
            className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646] disabled:bg-stone-200 disabled:text-stone-500"
            onClick={() => {
              const result = approveExpensesMonth(view.year, view.month);
              setMessage(
                result.ok
                  ? { text: "この月の経費をまとめて承認しました。", ok: true }
                  : { text: result.reason, ok: false },
              );
            }}
          >
            この月の経費をまとめて承認する（未承認 {pendingCount}件）
          </button>
          <p className="text-base leading-relaxed text-stone-700">
            1件ずつ承認することもできます。下の一覧の「承認する」を押してください。
          </p>
        </>
      ) : (
        <p className="text-base leading-relaxed text-stone-700">
          承認できるのは、システム管理者と理事会役員です。
        </p>
      )}
      {message ? (
        <p
          className={`text-base font-bold ${message.ok ? "text-[#2a5646]" : "text-red-800"}`}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}
    </section>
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
