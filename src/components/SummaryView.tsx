"use client";

import { useState } from "react";
import { MonthGrid } from "@/components/MonthGrid";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { useApp } from "@/context/AppContext";
import {
  findConfirmedMonth,
  membersFromConfirmed,
  monthHasEnded,
  summaryFromConfirmed,
} from "@/lib/confirmed";
import { approvalForMonth, approvalRewardsForMonth, reimbursementTotals } from "@/lib/expenses";
import { approvalRecipients, displayName } from "@/lib/members";
import { formatLongDate, formatYen, monthTitle, parseDateKey } from "@/lib/schedule";
import {
  summarizeMonth,
  summaryCsv,
  summaryCsvFilename,
  welfarePool,
  WELFARE_POOL_MIN_COUNT,
  WELFARE_POOL_PER_PERSON,
  type MonthSummary,
} from "@/lib/summary";
import type { Member, ShiftDay } from "@/lib/types";

export function SummaryView() {
  const {
    currentUser,
    members,
    view,
    today,
    todayKey,
    shiftsForMonth,
    confirmedMonths,
    confirmMonth,
    workdayApprovals,
    expenses,
  } = useApp();
  const monthDays = shiftsForMonth(view.year, view.month);
  const confirmed = findConfirmedMonth(confirmedMonths, view.year, view.month);
  // その月の承認報酬（稼働日の承認ボタンを押した人に1件3,000円。経費の承認に報酬はない）。確定した月は確定の記録のものを使う。
  const liveApproverRewards = approvalRewardsForMonth(
    workdayApprovals,
    view.year,
    view.month,
  );
  // 理事会役員は管理人ではないので、労働報酬の集計には入れない。
  const managers = members.filter((member) => !member.office && !member.boardOfficer);
  const liveSummary = summarizeMonth(
    monthDays,
    currentUser?.id ?? null,
    managers,
    liveApproverRewards,
  );
  // 福利厚生プール：見ている年の担当回数を数える（表示のみ）。
  // 未来の担当は数えず、今日より前の終わった稼働日だけを数える。
  const yearSummaries = Array.from({ length: 12 }, (_, monthIndex) =>
    summarizeMonth(
      shiftsForMonth(view.year, monthIndex).filter((day) => day.date < todayKey),
      null,
      managers,
    ),
  );
  const pool = welfarePool(yearSummaries, members);
  const summary = confirmed ? summaryFromConfirmed(confirmed) : liveSummary;
  const office = Boolean(currentUser?.office);
  // 理事会役員は報酬集計だけ見られる（ほかの人の行も含む）。
  const seesEveryone =
    currentUser?.role === "admin" ||
    Boolean(currentUser?.systemAdmin) ||
    Boolean(currentUser?.boardOfficer);
  // 稼働日の確定はシステム管理者だけ（理事会役員は承認だけ。代理人と管理者ロールはできない）。
  const canConfirm = Boolean(currentUser?.systemAdmin);
  const canExportAll = seesEveryone || office;
  const payees = (confirmed ? membersFromConfirmed(confirmed) : members).filter(
    (member) => !member.office && !member.boardOfficer,
  );
  const exportMembers = canExportAll
    ? payees
    : payees.filter((member) => member.id === currentUser?.id);
  // 確定した月の立替経費は、確定の記録に残した値を使う。
  // 記録が無い旧データの確定月だけ、現在の一覧から出す。
  const monthReimbursements =
    confirmed?.reimbursements ?? reimbursementTotals(expenses, view.year, view.month);
  const exportReimbursements = canExportAll
    ? monthReimbursements
    : monthReimbursements.filter((item) => item.memberId === currentUser?.id);
  const listed = seesEveryone
    ? payees
    : payees.filter((member) => member.id === currentUser?.id);
  const monthEnded = monthHasEnded(view.year, view.month, today.year, today.month);
  const pendingExpenseCount = expenses.filter(
    (expense) =>
      expense.year === view.year && expense.month === view.month && expense.status === "submitted",
  ).length;
  // 理事会役員は、報酬集計タブでは月カレンダーと承認ボタンと福利厚生プールだけを見る。
  const isOfficer = Boolean(currentUser?.boardOfficer && !currentUser?.systemAdmin);
  if (isOfficer) {
    return (
      <div className="flex flex-col gap-4">
        <MonthSwitcher />
        <h2 className="text-2xl font-bold text-stone-950">報酬集計</h2>
        <p className="text-base leading-relaxed text-stone-700">
          管理室にあるカレンダー（管理人が担当日に判子を押すもの）と突き合わせて、担当が一致しているか確認します。担当の変更は、ここではできません。
        </p>
        <MonthCalendarSection
          monthDays={monthDays}
          todayKey={todayKey}
          members={members}
          highlightUserId={undefined}
          description="名前は、部屋番号とその日の担当です。担当が決まっていない日はグレーです。「空きあり」はもう1枠空いている日、「交代募集」は交代を募集している日です。"
        />
        <WorkdayApprovalSection monthEnded={monthEnded} confirmed={Boolean(confirmed)} />
        <WelfarePoolSection pool={pool} payees={payees} year={view.year} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <MonthSwitcher />
      <h2 className="text-2xl font-bold text-stone-950">報酬集計</h2>
      <p className="text-base leading-relaxed text-stone-700">
        {office
          ? "この月の給与をCSVで保存できます。担当の変更はできません。"
          : "担当1回につき6,000円です。全員同じ金額で、午後の立会いがある日は＋5,000円です。"}
      </p>
      <button
        type="button"
        className="min-h-14 rounded-2xl border-2 border-[#b7cbe4] bg-white text-lg font-bold text-[#4a6890]"
        onClick={() =>
          downloadSummary(
            view.year,
            view.month,
            summary,
            exportMembers,
            canExportAll ? members : undefined,
            exportReimbursements,
            canExportAll ? undefined : currentUser?.room,
          )
        }
      >
        {canExportAll
          ? "この月の全員の給与をCSVでダウンロード"
          : "この月の自分の給与をCSVでダウンロード"}
      </button>
      <p className="text-base leading-relaxed text-stone-700">
        {office
          ? "管理会社は、全員の報酬が入ったファイルを保存します。承認済みと精算済みの立て替えも、その人の支払い合計に足します。未承認は入りません。"
          : seesEveryone
            ? "管理者、システム管理者、理事会役員は、全員の報酬が入ったファイルを保存します。承認済みと精算済みの立て替えも、その人の支払い合計に足します。未承認は入りません。"
            : "管理人は、自分の行だけを保存します。自分の承認済みと精算済みの立て替えも、支払い合計に足します。"}
      </p>
      {office ? null : canConfirm ? (
        <ConfirmReward
          key={`${view.year}-${view.month}`}
          ended={monthEnded}
          approved={Boolean(approvalForMonth(workdayApprovals, view.year, view.month))}
          pendingExpenseCount={pendingExpenseCount}
          confirmedOn={confirmed?.confirmedOn}
          title={monthTitle(view.year, view.month)}
          onConfirm={() => confirmMonth(view.year, view.month)}
        />
      ) : confirmed ? (
        <p className="text-base leading-relaxed text-stone-700">
          この月の報酬は確定しています。担当は変更できません。
        </p>
      ) : null}

      {office ? null : <WorkdayApprovalSection monthEnded={monthEnded} confirmed={Boolean(confirmed)} />}

      {office || !seesEveryone ? null : (
        <>
          <section className="grid grid-cols-2 gap-3">
            <Stat label="稼働枠" value={`${summary.totalSlots}枠`} />
            <Stat label="確定" value={`${summary.filledSlots}枠`} />
            <Stat label="空き枠" value={`${summary.openSlots}枠`} />
            <Stat label="交代募集" value={`${summary.seekingSlots}枠`} />
          </section>
          <section className="rounded-2xl border border-[#efe3d4] bg-white p-4">
            <h2 className="text-base font-bold text-stone-700">確定した報酬の合計</h2>
            <p className="mt-1 text-3xl font-bold text-[#4a6890]">
              {formatYen(summary.confirmedPay)}
            </p>
            {summary.approverRewards.map((reward) => {
              const member = members.find((entry) => entry.id === reward.memberId);
              return (
                <p
                  key={`${reward.kind}-${reward.memberId}`}
                  className="mt-3 text-base leading-relaxed text-stone-800"
                >
                  承認報酬（稼働日）{" "}
                  {formatYen(reward.amount)}
                  {member ? `（${displayName(member)}）` : "（削除された管理人）"}
                </p>
              );
            })}
            <p className="mt-1 text-lg font-bold text-[#4a6890]">
              月の合計 {formatYen(summary.confirmedPay + summary.approverPay)}
            </p>
            <p className="mt-3 text-base leading-relaxed text-stone-800">
              空き枠もすべて埋まった場合は{" "}
              {formatYen(summary.potentialPay + summary.approverPay)} です。
            </p>
          </section>
        </>
      )}

      {office ? null : (
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-bold text-stone-950">
          {seesEveryone ? "部屋ごとの報酬" : "あなたの報酬"}
        </h2>
        {listed.map((member) => {
          const row = summary.members.find((item) => item.memberId === member.id) ?? {
            count: 0,
            afternoonCount: 0,
            afternoonBonus: 0,
            pay: 0,
          };
          const isMe = member.id === currentUser?.id;
          return (
            <article
              key={member.id}
              className={`rounded-2xl border-2 p-4 ${
                isMe ? "border-[#a9d4c2] bg-[#eef8f3]" : "border-[#efe3d4] bg-white"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="shrink-0 text-lg font-bold text-stone-950">
                  {displayName(member)}
                  {member.role === "admin" ? "（管理者）" : ""}
                  {seesEveryone && isMe ? "（あなた）" : ""}
                </h3>
              </div>
              <p className="mt-1 text-base text-stone-800">担当 {row.count}回</p>
              {row.afternoonCount > 0 ? (
                <p className="mt-1 text-base text-stone-800">
                  午後の立会い {row.afternoonCount}回（＋{formatYen(row.afternoonBonus)}）
                </p>
              ) : null}
              <p className="mt-1 text-lg font-bold text-[#4a6890]">{formatYen(row.pay)}</p>
            </article>
          );
        })}
      </section>
      )}

      {office ? null : (
        <WelfarePoolSection pool={pool} payees={payees} year={view.year} />
      )}

      <MonthCalendarSection
        monthDays={monthDays}
        todayKey={todayKey}
        members={members}
        highlightUserId={office ? undefined : currentUser?.id}
        description={
          office
            ? "名前は、部屋番号とその日の担当です。担当が決まっていない日はグレーです。「空きあり」はもう1枠空いている日、「交代募集」は交代を募集している日です。"
            : "黄色は、あなたの担当です。名前は部屋番号と担当者です。担当が決まっていない日はグレーです。「空きあり」はもう1枠空いている日、「交代募集」は交代を募集している日です。"
        }
      />
    </div>
  );
}

/** その月の担当カレンダー（読み取り専用）。役員は管理室のカレンダーと突き合わせて確認する。 */
function MonthCalendarSection({
  monthDays,
  todayKey,
  members,
  highlightUserId,
  description,
}: {
  monthDays: ShiftDay[];
  todayKey: string;
  members: Member[];
  highlightUserId?: string;
  description: string;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xl font-bold text-stone-950">この月の担当</h2>
      <p className="text-base leading-relaxed text-stone-700">{description}</p>
      <MonthGrid
        days={monthDays}
        todayKey={todayKey}
        members={members.filter((member) => !member.office)}
        variant="summary"
        highlightUserId={highlightUserId}
      />
    </section>
  );
}

/** 福利厚生プール（表示のみ）。役員にもそのまま見せる。 */
function WelfarePoolSection({
  pool,
  payees,
  year,
}: {
  pool: ReturnType<typeof welfarePool>;
  payees: Member[];
  year: number;
}) {
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h2 className="text-xl font-bold text-stone-950">福利厚生プール（{year}年）</h2>
      <p className="text-base leading-relaxed text-stone-700">
        終わった稼働日（今日より前）で年に{WELFARE_POOL_MIN_COUNT}回以上担当した人に、1人あたり
        {formatYen(WELFARE_POOL_PER_PERSON)}を計上します。これから先の担当は数えません。使い道は、その時のメンバーで自由に決めます。
      </p>
      {pool.eligible.length === 0 ? (
        <p className="text-base leading-relaxed text-stone-700">
          まだ{WELFARE_POOL_MIN_COUNT}回以上担当した人はいません。
        </p>
      ) : (
        <>
          <p className="text-lg font-bold text-[#4a6890]">プール合計 {formatYen(pool.poolTotal)}</p>
          {pool.eligible.map((item) => {
            const member = payees.find((entry) => entry.id === item.memberId);
            if (!member) return null;
            return (
              <p key={item.memberId} className="text-base text-stone-800">
                {displayName(member)}：{item.count}回
              </p>
            );
          })}
        </>
      )}
    </section>
  );
}

/** その月の稼働日の承認（報酬集計タブ）。理事会役員は承認だけ。 */
function WorkdayApprovalSection({
  monthEnded,
  confirmed,
}: {
  monthEnded: boolean;
  confirmed: boolean;
}) {
  const {
    currentUser,
    members,
    view,
    workdayApprovals,
    approveWorkdays,
  } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const approval = approvalForMonth(workdayApprovals, view.year, view.month);
  const approvedBy = approval
    ? members.find((member) => member.id === approval.approvedBy)
    : undefined;
  const recipients = approvalRecipients(members);
  const canApprove =
    Boolean(currentUser?.systemAdmin || currentUser?.boardOfficer) && !approval && !confirmed;

  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">
        稼働日の承認（{monthTitle(view.year, view.month)}）
      </h3>
      <p className="text-base leading-relaxed text-stone-700">
        月末に、理事会役員がこの月の稼働日を確認して承認します。承認すると、管理会社と三役にメールを送ります。自動で送るのは、バックエンドを入れてからになります。承認した人に、承認1件につき3,000円の報酬が付きます。
      </p>
      <p className="text-base leading-relaxed text-stone-700">
        承認する人は、理事会役員同士で決めます。理事会役員の誰でも承認できます。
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
          に承認しました。
        </p>
      ) : confirmed ? (
        <p className="text-base leading-relaxed text-stone-700">
          この月はすでに確定しています。
        </p>
      ) : canApprove ? (
        <>
          <button
            type="button"
            disabled={!monthEnded}
            className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646] disabled:bg-stone-200 disabled:text-stone-500"
            onClick={() => {
              const result = approveWorkdays(view.year, view.month);
              setMessage(
                result.ok
                  ? { text: "承認お疲れさまでした。次月3000円の報酬が支払われます", ok: true }
                  : { text: result.reason, ok: false },
              );
            }}
          >
            この月の稼働日を承認する
          </button>
          {!monthEnded ? (
            <p className="text-base leading-relaxed text-stone-700">
              この月が終わってから承認できます。
            </p>
          ) : null}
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

function ConfirmReward({
  ended,
  approved,
  pendingExpenseCount,
  confirmedOn,
  title,
  onConfirm,
}: {
  ended: boolean;
  /** 稼働日の承認が済んでいるか。承認が先、確定が後。 */
  approved: boolean;
  /** その月の未承認の立て替え。残っていると確定後に承認できなくなる。 */
  pendingExpenseCount: number;
  confirmedOn?: string;
  title: string;
  onConfirm: () => { ok: true } | { ok: false; reason: string };
}) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");

  if (confirmedOn) {
    return (
      <p className="rounded-2xl bg-[#f6e3a1] px-4 py-3 text-base leading-relaxed font-bold text-[#6a5214]">
        {formatLongDate(parseDateKey(confirmedOn))}に確定しました。{title}の担当と報酬は変更できません。
      </p>
    );
  }

  if (!ended || !approved || pendingExpenseCount > 0) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled
          className="min-h-14 rounded-2xl bg-stone-200 text-lg font-bold text-stone-500"
        >
          この月の稼働日と報酬を確定する
        </button>
        {!ended ? (
          <p className="text-base leading-relaxed text-stone-700">
            この月が終わってから確定できます。確定した月の担当と報酬は、あとから変えられません。
          </p>
        ) : null}
        {!approved ? (
          <p className="text-base leading-relaxed font-bold text-stone-800">
            まだ稼働日の承認が済んでいません。理事会役員（またはシステム管理者）が承認してから確定できます。
          </p>
        ) : null}
        {pendingExpenseCount > 0 ? (
          <p className="text-base leading-relaxed font-bold text-stone-800">
            未承認の立て替えが{pendingExpenseCount}件あります。承認してから確定してください。確定すると、未承認の立て替えは承認できなくなります。
          </p>
        ) : null}
      </div>
    );
  }

  if (!asking) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
          onClick={() => {
            setError("");
            setAsking(true);
          }}
        >
          この月の稼働日と報酬を確定する
        </button>
        <p className="text-base leading-relaxed text-stone-700">
          月末に確定すると、{title}の担当と報酬はあとから変えられません。
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-[#c4a24a] bg-[#fff8e4] p-4">
      <p className="text-base leading-relaxed font-bold text-stone-950">
        {title}の稼働日と報酬を確定します。担当と金額は、このあとに変えられません。
      </p>
      {error ? (
        <p className="text-base font-bold text-red-800" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
        onClick={() => {
          const result = onConfirm();
          if (!result.ok) setError(result.reason);
        }}
      >
        確定する
      </button>
      <button
        type="button"
        className="min-h-14 rounded-2xl border-2 border-stone-300 bg-white text-lg font-bold text-stone-800"
        onClick={() => setAsking(false)}
      >
        やめる
      </button>
    </div>
  );
}

function downloadSummary(
  year: number,
  month: number,
  summary: MonthSummary,
  members: Member[],
  approverDirectory?: readonly Member[],
  reimbursements?: readonly { memberId: string; amount: number }[],
  room?: string,
) {
  const csv = `\uFEFF${summaryCsv(year, month, summary, members, approverDirectory, reimbursements)}`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = summaryCsvFilename(year, month, room);
  link.click();
  URL.revokeObjectURL(url);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#efe3d4] bg-white px-4 py-3">
      <p className="text-base text-stone-700">{label}</p>
      <p className="text-2xl font-bold text-stone-950">{value}</p>
    </div>
  );
}
