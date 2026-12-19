"use client";

import { useState } from "react";
import { ExpenseCard, ExpenseSection } from "@/components/ExpenseSection";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { useApp } from "@/context/AppContext";
import { approvalForMonth, expenseCsv, expenseCsvFilename } from "@/lib/expenses";
import { approvalRecipients, displayName } from "@/lib/members";
import { formatLongDate, formatYen, monthTitle, parseDateKey } from "@/lib/schedule";
import type { Expense } from "@/lib/expenses";

/** 立て替え経費の画面（issue #2）。労働報酬の報酬集計とは別のタブ。 */
export function ExpenseView() {
  const { currentUser, members, view, expenses } = useApp();
  const office = Boolean(currentUser?.office);
  // 理事会役員は経費の承認をしない（稼働日の承認だけ）。立て替え経費のセクションは出さない。
  const isOfficer = Boolean(currentUser?.boardOfficer && !currentUser?.systemAdmin);

  return (
    <div className="flex flex-col gap-4">
      <MonthSwitcher />
      <h2 className="text-2xl font-bold text-stone-950">経費精算</h2>
      <p className="text-base leading-relaxed text-stone-700">
        管理人が立て替えた経費の申請と承認をする画面です。労働報酬とは別です。
      </p>
      {office || isOfficer ? null : <ExpenseApprovalSection />}
      {isOfficer ? (
        <p className="text-base leading-relaxed text-stone-700">
          経費の承認は、申請者以外の管理人が行います。理事会役員は稼働日の承認だけを行います。
        </p>
      ) : office ? (
        <>
          <p className="text-base leading-relaxed text-stone-700">
            管理会社の担当は、経費の申請・承認はできません。この月の立て替えを、承認されたものと、まだ承認されていないものに分けて確認できます。
          </p>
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
          <OfficeExpenseReference />
        </>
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

/**
 * 管理会社の担当が見る、その月の立て替えの参照（読み取り専用）。
 * 「承認された経費」（承認済みと精算済み）と「未承認の立替経費」（未承認）に分けて出す。
 */
function OfficeExpenseReference() {
  const { view, expenses } = useApp();
  const monthExpenses = expenses
    .filter((expense) => expense.year === view.year && expense.month === view.month)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const approved = monthExpenses.filter(
    (expense) => expense.status === "approved" || expense.status === "settled",
  );
  const unapproved = monthExpenses.filter((expense) => expense.status === "submitted");
  const totalOf = (list: Expense[]) =>
    list.reduce((sum, expense) => sum + expense.amount, 0);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
        <h3 className="text-xl font-bold text-stone-950">
          承認された経費（{monthTitle(view.year, view.month)}）
        </h3>
        <p className="text-base leading-relaxed text-stone-700">
          承認済みと精算済みの立て替えです。合計 {formatYen(totalOf(approved))}。
        </p>
        {approved.length === 0 ? (
          <p className="text-base leading-relaxed text-stone-700">
            承認された経費はまだありません。
          </p>
        ) : (
          approved.map((expense) => (
            <ExpenseCard
              key={expense.id}
              expense={expense}
              canApprove={false}
              canSettle={false}
              onApprove={() => {}}
              onSettle={() => {}}
            />
          ))
        )}
      </section>
      <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
        <h3 className="text-xl font-bold text-stone-950">
          未承認の立替経費（{monthTitle(view.year, view.month)}）
        </h3>
        <p className="text-base leading-relaxed text-stone-700">
          まだ承認されていない立て替えです。合計 {formatYen(totalOf(unapproved))}。
        </p>
        {unapproved.length === 0 ? (
          <p className="text-base leading-relaxed text-stone-700">
            未承認の立替経費はありません。
          </p>
        ) : (
          unapproved.map((expense) => (
            <ExpenseCard
              key={expense.id}
              expense={expense}
              canApprove={false}
              canSettle={false}
              onApprove={() => {}}
              onSettle={() => {}}
            />
          ))
        )}
      </section>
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
    approveExpensesMonth,
    isMonthConfirmed,
  } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const approval = approvalForMonth(expenseApprovals, view.year, view.month);
  const approvedBy = approval
    ? members.find((member) => member.id === approval.approvedBy)
    : undefined;
  const pending = expenses.filter(
    (expense) =>
      expense.year === view.year && expense.month === view.month && expense.status === "submitted",
  );
  // 自分の申請は承認できないので、まとめ承認の対象から外す。
  const approvableCount = pending.filter(
    (expense) => expense.submittedBy !== currentUser?.id,
  ).length;
  const ownPendingCount = pending.length - approvableCount;
  const recipients = approvalRecipients(members);
  const confirmed = isMonthConfirmed(view.year, view.month);
  const canApprove =
    Boolean(currentUser && !currentUser.office && !currentUser.boardOfficer) &&
    !approval &&
    !confirmed;

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">
        経費の承認（{monthTitle(view.year, view.month)}）
      </h3>
      <p className="text-base leading-relaxed text-stone-700">
        月末に、申請者以外の管理人がこの月の立て替えを確認して承認します。承認すると、管理会社と三役にメールを送ります。自動で送るのは、バックエンドを入れてからになります。経費の承認に報酬はありません。
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        承認は、申請者以外の管理人がします。自分の申請は承認できません。
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        送り先：
        {recipients.map((entry) => `${entry.label}（${entry.email || "メールアドレス未登録"}）`).join("、")}
      </p>
      {approval ? (
        <p className="text-base font-bold text-[#2a5646]" role="status">
          {monthTitle(view.year, view.month)}分は
          {approvedBy ? displayName(approvedBy) : "削除された管理人"}さんが
          {approval.approvedOn
            ? formatLongDate(parseDateKey(approval.approvedOn))
            : ""}
          にまとめて承認しました。
        </p>
      ) : confirmed ? (
        <p className="text-base leading-relaxed text-stone-700">
          この月はすでに確定しています。経費の承認はできません。
        </p>
      ) : canApprove ? (
        <>
          <button
            type="button"
            disabled={approvableCount === 0}
            className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646] disabled:bg-stone-200 disabled:text-stone-500"
            onClick={() => {
              const result = approveExpensesMonth(view.year, view.month);
              setMessage(
                result.ok
                  ? {
                      text:
                        ownPendingCount > 0
                          ? `承認しました。自分の申請（${ownPendingCount}件）は承認していません。ほかの管理人に承認してもらってください。`
                          : "承認しました。",
                      ok: true,
                    }
                  : { text: result.reason, ok: false },
              );
            }}
          >
            この月の経費をまとめて承認する（未承認 {approvableCount}件）
          </button>
          {ownPendingCount > 0 ? (
            <p className="text-base leading-relaxed text-stone-700">
              自分の申請（{ownPendingCount}件）は対象外です。ほかの管理人に承認してもらってください。
            </p>
          ) : null}
          {approvableCount === 0 && pending.length > 0 ? (
            <p className="text-base leading-relaxed text-stone-700">
              この月の未承認は、すべて自分の申請です。ほかの管理人に承認してもらってください。
            </p>
          ) : null}
          <p className="text-base leading-relaxed text-stone-700">
            1件ずつ承認することもできます。下の一覧の「承認する」を押してください。
          </p>
        </>
      ) : (
        <p className="text-base leading-relaxed text-stone-700">
          承認できるのは、申請者以外の管理人です。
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
