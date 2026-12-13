"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { displayName } from "@/lib/members";
import { downscaleReceipt, expenseStatusLabel, type Expense } from "@/lib/expenses";
import { formatYen, monthTitle, parseDateKey, formatLongDate } from "@/lib/schedule";

/**
 * 立て替え経費の申請・承認・精算（issue #2）。経費の画面に置く。
 * readOnly のときは、申請フォームと1件ずつのボタンを出さない（理事会役員用）。
 * 役員は、内容と領収書の写真を確認するだけの一覧として使う。承認は上の「まとめて承認する」ボタンでする。
 */
export function ExpenseSection({ readOnly = false }: { readOnly?: boolean }) {
  const {
    currentUser,
    members,
    view,
    todayKey,
    expenses,
    monthlyApprovers,
    submitExpense,
    approveExpense,
    settleExpense,
  } = useApp();
  const [date, setDate] = useState(todayKey);
  const [item, setItem] = useState("");
  const [amount, setAmount] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState("");
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const office = Boolean(currentUser?.office);
  const isSystemAdmin = Boolean(currentUser?.systemAdmin);
  const isBoardOfficer = Boolean(currentUser?.boardOfficer);
  const monthExpenses = expenses
    .filter((expense) => expense.year === view.year && expense.month === view.month)
    .slice()
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const approver = monthlyApprovers.find(
    (entry) => entry.year === view.year && entry.month === view.month,
  );
  const approverMember = approver
    ? members.find((member) => member.id === approver.memberId)
    : undefined;
  const monthTotal = monthExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const unsettledTotal = monthExpenses
    .filter((expense) => expense.status !== "settled")
    .reduce((sum, expense) => sum + expense.amount, 0);

  function canApprove(expense: Expense): boolean {
    if (readOnly || !currentUser) return false;
    if (isSystemAdmin) return true;
    if (!isBoardOfficer) return false;
    if (approver && approver.memberId !== currentUser.id) return false;
    return expense.status === "submitted";
  }

  async function onPhotoFile(file: File | undefined) {
    if (!file) return;
    setProcessingPhoto(true);
    setMessage(null);
    try {
      const dataUrl = await downscaleReceipt(file);
      setReceipt(dataUrl);
      setReceiptName(file.name);
    } catch (error) {
      setReceipt(null);
      setReceiptName("");
      setMessage({
        text: error instanceof Error ? error.message : "写真を読み込めませんでした。",
        ok: false,
      });
    } finally {
      setProcessingPhoto(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const amountNumber = Number(amount.replace(/[,\s]/g, ""));
    const result = submitExpense({
      date,
      item,
      amount: amountNumber,
      receipt: receipt ?? "",
    });
    if (result.ok) {
      setMessage({ text: "立て替えを申請しました。", ok: true });
      setItem("");
      setAmount("");
      setReceipt(null);
      setReceiptName("");
    } else {
      setMessage({ text: result.reason, ok: false });
    }
  }

  if (office) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h2 className="text-xl font-bold text-stone-950">
        立て替え経費（{monthTitle(view.year, view.month)}）
      </h2>
      <p className="text-base leading-relaxed text-stone-700">
        {readOnly
          ? "この月の立て替え経費の一覧です。内容と領収書の写真を確認します。1件ずつの承認ボタンは出ません。承認は、上の「この月の経費をまとめて承認する」ボタンでします。"
          : "管理人が立て替えた経費を申請します。領収書の写真は必ず付けてください。理事会役員が内容と写真を確認して承認し、承認された分だけ管理会社を通じて精算します。"}
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        今月の承認担当：
        {approverMember ? displayName(approverMember) : "決まっていません（理事会役員の誰でも承認できます）"}
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        承認担当者の報酬：月3,000円です。承認担当が決まっている月は、集計の月の合計に含みます。
      </p>

      {readOnly ? null : (
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <label className="text-base font-bold text-stone-900" htmlFor="expense-date">
          立て替えた日
        </label>
        <input
          id="expense-date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <label className="text-base font-bold text-stone-900" htmlFor="expense-item">
          品目・内容
        </label>
        <input
          id="expense-item"
          value={item}
          onChange={(event) => setItem(event.target.value)}
          autoComplete="off"
          placeholder="例：ゴミ袋、清掃用具"
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <label className="text-base font-bold text-stone-900" htmlFor="expense-amount">
          金額（円）
        </label>
        <input
          id="expense-amount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="numeric"
          autoComplete="off"
          placeholder="例：1500"
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <label className="text-base font-bold text-stone-900" htmlFor="expense-receipt">
          領収書の写真（必須）
        </label>
        <input
          id="expense-receipt"
          type="file"
          accept="image/*"
          onChange={(event) => void onPhotoFile(event.target.files?.[0])}
          className="text-base text-stone-800"
        />
        {processingPhoto ? (
          <p className="text-base text-stone-700">写真を小さくしています…</p>
        ) : null}
        {receipt ? (
          <a href={receipt} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receipt}
              alt={receiptName ? `${receiptName}の領収書` : "領収書の写真"}
              className="max-h-48 w-auto rounded-xl border border-stone-300"
            />
          </a>
        ) : null}
        <p className="text-base leading-relaxed text-stone-700">
          写真はこの端末に小さくして保存します。試作版のため、本番では管理会社と相談して正式な保存場所を決めます。
        </p>
        <button
          type="submit"
          disabled={processingPhoto}
          className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646] disabled:bg-stone-200 disabled:text-stone-500"
        >
          立て替えを申請する
        </button>
        {message ? (
          <p
            className={`text-base font-bold ${message.ok ? "text-[#2a5646]" : "text-red-800"}`}
            role={message.ok ? "status" : "alert"}
          >
            {message.text}
          </p>
        ) : null}
      </form>
      )}

      <h3 className="text-lg font-bold text-stone-950">今月の申請</h3>
      {monthExpenses.length === 0 ? (
        <p className="text-base leading-relaxed text-stone-700">
          今月の申請はまだありません。
        </p>
      ) : (
        <>
          <p className="text-base text-stone-800">
            合計 {formatYen(monthTotal)}（未精算 {formatYen(unsettledTotal)}）
          </p>
          {monthExpenses.map((expense) => (
            <ExpenseCard
              key={expense.id}
              expense={expense}
              canApprove={canApprove(expense)}
              canSettle={!readOnly && isSystemAdmin && expense.status === "approved"}
              onApprove={() => {
                const result = approveExpense(expense.id);
                setMessage(
                  result.ok
                    ? { text: "承認しました。", ok: true }
                    : { text: result.reason, ok: false },
                );
              }}
              onSettle={() => {
                const result = settleExpense(expense.id);
                setMessage(
                  result.ok
                    ? { text: "精算済みにしました。", ok: true }
                    : { text: result.reason, ok: false },
                );
              }}
            />
          ))}
        </>
      )}
    </section>
  );
}

export function ExpenseCard({
  expense,
  canApprove,
  canSettle,
  onApprove,
  onSettle,
}: {
  expense: Expense;
  canApprove: boolean;
  canSettle: boolean;
  onApprove: () => void;
  onSettle: () => void;
}) {
  const { members } = useApp();
  const submittedBy = members.find((member) => member.id === expense.submittedBy);
  const approvedBy = expense.approvedBy
    ? members.find((member) => member.id === expense.approvedBy)
    : undefined;
  const settledBy = expense.settledBy
    ? members.find((member) => member.id === expense.settledBy)
    : undefined;
  return (
    <article className="rounded-2xl border border-[#efe3d4] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-lg font-bold text-stone-950">{expense.item}</h4>
          <p className="mt-1 text-base text-stone-700">
            {formatLongDate(parseDateKey(expense.date))}・
            {submittedBy ? displayName(submittedBy) : "削除された住人"}
          </p>
          <p className="mt-1 text-lg font-bold text-[#4a6890]">{formatYen(expense.amount)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-[#dce8f6] px-3 py-1 text-sm font-bold text-[#3e5878]">
          {expenseStatusLabel(expense.status)}
        </span>
      </div>
      <a href={expense.receipt} target="_blank" rel="noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={expense.receipt}
          alt={`${expense.item}の領収書`}
          className="mt-3 max-h-48 w-auto rounded-xl border border-stone-300"
        />
      </a>
      {approvedBy ? (
        <p className="mt-2 text-base text-stone-700">
          承認：{displayName(approvedBy)}
          {expense.approvedOn ? `（${formatLongDate(parseDateKey(expense.approvedOn))}）` : ""}
        </p>
      ) : null}
      {settledBy ? (
        <p className="mt-1 text-base text-stone-700">
          精算：{displayName(settledBy)}
          {expense.settledOn ? `（${formatLongDate(parseDateKey(expense.settledOn))}）` : ""}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        {expense.status === "submitted" && canApprove ? (
          <button
            type="button"
            className="min-h-12 flex-1 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
            onClick={onApprove}
          >
            承認する
          </button>
        ) : null}
        {canSettle ? (
          <button
            type="button"
            className="min-h-12 flex-1 rounded-2xl border-2 border-[#b7cbe4] bg-white text-lg font-bold text-[#4a6890]"
            onClick={onSettle}
          >
            精算済みにする
          </button>
        ) : null}
      </div>
    </article>
  );
}
