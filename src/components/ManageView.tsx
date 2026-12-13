"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { displayName } from "@/lib/members";
import { addMonths, monthTitle } from "@/lib/schedule";
import {
  assignmentsForMonth,
  WORK_WEEKDAY_LABELS,
  WORK_WEEKDAYS,
  type WorkWeekday,
} from "@/lib/weekdayAssignments";
import type { Member, Role } from "@/lib/types";

export function ManageView() {
  const { currentUser, members, setMemberRole, setBoardOfficer, addMember, addBoardOfficer, updateMember, removeMember } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [room, setRoom] = useState("");
  const [name, setName] = useState("");
  const [officerRoom, setOfficerRoom] = useState("");
  const [officerName, setOfficerName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRoom, setEditRoom] = useState("");
  const [editName, setEditName] = useState("");
  /** 役割の変更と住人の削除は、システム管理者とその代理人の操作です。 */
  const isSystemAdmin = Boolean(currentUser?.systemAdmin);
  const canManageSystem = Boolean(
    currentUser?.systemAdmin || currentUser?.deputySystemAdmin,
  );

  function report(result: { ok: true } | { ok: false; reason: string }, success: string) {
    setMessage(result.ok ? { text: success, ok: true } : { text: result.reason, ok: false });
  }

  function changeRole(memberId: string, role: Role) {
    report(setMemberRole(memberId, role), "役割を保存しました。");
  }

  function startEdit(member: Member) {
    setEditingId(member.id);
    setEditRoom(member.room);
    setEditName(member.name);
    setMessage(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold text-stone-950">住人の管理</h2>
      <p className="text-base leading-relaxed text-stone-700">
        住人の追加、部屋と名前の編集、翌月の曜日担当ができます。役割の変更と住人の削除は、システム管理者だけができます。管理者は2人までです。管理者にすると、備考、午後の立会い、代わりの担当登録ができます。全員の報酬は同じ金額です。報酬の振込は管理会社が管理費引き落としに使っている口座を使い、アプリでは口座情報を管理しません。理事会役員は管理人ではないので、住人の追加とは別に、システム管理者だけが追加します。自分のメールアドレスは、下の「自分のメールアドレス」で登録・変更できます。
      </p>

      <EmailSettingsSection key={currentUser?.id ?? "none"} />

      <DeputySection />

      <MonthlyApproverSection />

      <WeekdayAssignmentSection />

      <form
        className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const result = addMember(room, name);
          report(result, "住人を追加しました");
          if (result.ok) {
            setRoom("");
            setName("");
          }
        }}
      >
        <h3 className="text-xl font-bold text-stone-950">住人を追加</h3>
        <label className="text-base font-bold text-stone-900" htmlFor="new-room">
          部屋
        </label>
        <input
          id="new-room"
          value={room}
          onChange={(event) => setRoom(event.target.value)}
          autoComplete="off"
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <label className="text-base font-bold text-stone-900" htmlFor="new-name">
          名前
        </label>
        <input
          id="new-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <button
          type="submit"
          className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
        >
          追加する
        </button>
        {editingId ? null : <Status message={message} />}
      </form>

      {isSystemAdmin ? (
        <form
          className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const result = addBoardOfficer(officerRoom, officerName);
            report(result, "理事会役員を追加しました");
            if (result.ok) {
              setOfficerRoom("");
              setOfficerName("");
            }
          }}
        >
          <h3 className="text-xl font-bold text-stone-950">理事会役員を追加</h3>
          <p className="text-base leading-relaxed text-stone-700">
            理事会役員は管理人ではないので、住人の追加とは別にここで追加します。役員は担当には入らず、労働報酬もありません。部屋がなければ空欄のままで「理事会」になります。見本で入っている理事長・監事・会計は、名前と部屋をあとから直してください。
          </p>
          <label className="text-base font-bold text-stone-900" htmlFor="new-officer-room">
            部屋（空欄のときは「理事会」）
          </label>
          <input
            id="new-officer-room"
            value={officerRoom}
            onChange={(event) => setOfficerRoom(event.target.value)}
            autoComplete="off"
            placeholder="理事会"
            className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
          />
          <label className="text-base font-bold text-stone-900" htmlFor="new-officer-name">
            名前（役職でも可）
          </label>
          <input
            id="new-officer-name"
            value={officerName}
            onChange={(event) => setOfficerName(event.target.value)}
            autoComplete="off"
            placeholder="例：理事長"
            className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
          />
          <button
            type="submit"
            className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
          >
            役員を追加する
          </button>
        </form>
      ) : null}

      {members.map((member) => {
        const isAdmin = member.role === "admin";
        const editing = editingId === member.id;
        return (
          <article key={member.id} className="rounded-2xl border border-[#efe3d4] bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold text-stone-950">{displayName(member)}</h3>
                <p className="mt-1 text-base text-stone-700">
                  {member.office
                    ? "管理会社"
                    : member.boardOfficer
                      ? "理事会役員"
                      : isAdmin
                        ? "管理者"
                        : "住人"}
                </p>
                {member.systemAdmin ? (
                  <p className="mt-1 text-base text-stone-700">システム管理者です。役割の変更と住人の削除ができます。</p>
                ) : null}
                {member.deputySystemAdmin ? (
                  <p className="mt-1 text-base text-stone-700">システム管理代理人です。役割の変更と住人の削除ができます。</p>
                ) : null}
                {member.boardOfficer ? (
                  <p className="mt-1 text-base text-stone-700">理事会役員です。立て替え経費と稼働日の承認ができます。確定はできません。</p>
                ) : null}
                <p className="mt-1 text-base text-stone-700">
                  メールアドレス：{member.email || "未登録"}
                </p>
                {member.office ? (
                  <p className="mt-1 text-base text-stone-700">
                    報酬のCSVを保存するだけです。担当には入りません。
                  </p>
                ) : null}
              </div>
              {member.office || !canManageSystem ? null : (
                <button
                  type="button"
                  className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${
                    isAdmin
                      ? "border border-stone-400 bg-white text-stone-800"
                      : "bg-[#dce8f6] text-[#3e5878]"
                  }`}
                  onClick={() => changeRole(member.id, isAdmin ? "resident" : "admin")}
                >
                  {isAdmin ? "住人に戻す" : "管理者にする"}
                </button>
              )}
            </div>
            {editing ? (
              <form
                className="mt-3 flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const result = updateMember(member.id, {
                    room: editRoom,
                    name: editName,
                  });
                  report(result, "住人を保存しました");
                  if (result.ok) setEditingId(null);
                }}
              >
                <label className="text-base font-bold text-stone-900" htmlFor={`room-${member.id}`}>
                  部屋
                </label>
                <input
                  id={`room-${member.id}`}
                  value={editRoom}
                  onChange={(event) => setEditRoom(event.target.value)}
                  autoComplete="off"
                  className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
                />
                <label className="text-base font-bold text-stone-900" htmlFor={`name-${member.id}`}>
                  名前
                </label>
                <input
                  id={`name-${member.id}`}
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  autoComplete="off"
                  className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
                />
                <Status message={message} />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="min-h-12 flex-1 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    className="min-h-12 flex-1 rounded-2xl border-2 border-stone-300 bg-white text-lg font-bold text-stone-900"
                    onClick={() => setEditingId(null)}
                  >
                    やめる
                  </button>
                </div>
              </form>
            ) : member.office ? null : (
              <div className="mt-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  className="text-base font-bold text-[#4a6890] underline"
                  onClick={() => startEdit(member)}
                >
                  編集
                </button>
                {member.systemAdmin || !isSystemAdmin ? null : (
                  <button
                    type="button"
                    className="text-base font-bold text-[#4a6890] underline"
                    onClick={() =>
                      report(
                        setBoardOfficer(member.id, !member.boardOfficer),
                        member.boardOfficer
                          ? "理事会役員を外しました。"
                          : "理事会役員にしました。",
                      )
                    }
                  >
                    {member.boardOfficer ? "理事会役員を外す" : "理事会役員にする"}
                  </button>
                )}
                {member.systemAdmin || !canManageSystem || (member.deputySystemAdmin && !isSystemAdmin) ? null : (
                  <button
                    type="button"
                    className="text-base font-bold text-red-800 underline"
                    onClick={() => {
                      const agreed = window.confirm(
                        `${displayName(member)} を削除します。この人の担当は空き枠に戻ります。`,
                      );
                      if (!agreed) return;
                      report(removeMember(member.id), "住人を削除しました");
                    }}
                  >
                    削除
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}

function Status({ message }: { message: { text: string; ok: boolean } | null }) {
  if (!message) return null;
  return (
    <p
      className={`text-base font-bold ${message.ok ? "text-[#2a5646]" : "text-red-800"}`}
      role={message.ok ? "status" : "alert"}
    >
      {message.text}
    </p>
  );
}

/** 自分のメールアドレスの登録・変更。ほかの人のメールアドレスは、ここでは変えられない。 */
function EmailSettingsSection() {
  const { currentUser, setMyEmail } = useApp();
  const [email, setEmail] = useState(currentUser?.email ?? "");
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  if (!currentUser) return null;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">自分のメールアドレス</h3>
      <p className="text-base leading-relaxed text-stone-700">
        承認のメールの宛先になります。稼働日や立て替え経費を承認すると、管理会社と三役にメールを送ります（自動で送るのは、バックエンドを入れてからになります）。管理会社の担当も、ここで自分のメールアドレスを登録します。ほかの人のメールアドレスは、ここでは変えられません。
      </p>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const result = setMyEmail(email);
          setMessage(
            result.ok
              ? { text: email.trim() ? "メールアドレスを保存しました。" : "メールアドレスを外しました。", ok: true }
              : { text: result.reason, ok: false },
          );
        }}
      >
        <label className="text-base font-bold text-stone-900" htmlFor="my-email">
          {displayName(currentUser)}のメールアドレス
        </label>
        <input
          id="my-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          autoComplete="email"
          placeholder="例：yoko@example.com"
          className="h-14 rounded-2xl border-2 border-stone-300 px-4 text-lg"
        />
        <p className="text-base leading-relaxed text-stone-700">
          いま登録されているメールアドレス：{currentUser.email || "未登録"}
        </p>
        <button
          type="submit"
          className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
        >
          メールアドレスを保存する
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
    </section>
  );
}

function DeputySection() {
  const { currentUser, members, setDeputy } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const systemAdmin = members.find((member) => member.systemAdmin);
  const deputy = members.find((member) => member.deputySystemAdmin);
  // 代理人は管理人の中から選ぶ。理事会役員は管理人ではないので候補に出ない。
  const candidates = members.filter(
    (member) => !member.office && !member.systemAdmin && !member.boardOfficer,
  );
  const isSystemAdmin = Boolean(currentUser?.systemAdmin);

  function change(value: string) {
    const result = setDeputy(value || null);
    setMessage(
      result.ok
        ? {
            text: value
              ? "システム管理代理人を保存しました。"
              : "システム管理代理人を外しました。",
            ok: true,
          }
        : { text: result.reason, ok: false },
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">システム管理代理人</h3>
      <p className="text-base leading-relaxed text-stone-700">
        システム管理者
        {systemAdmin ? `（${displayName(systemAdmin)}）` : ""}
        の代理人です。代理人は1名までで、新しい人を選ぶと前の代理人は外れます。代理人は、役割の変更と住人の削除がシステム管理者と同じようにできます。ただし、システム管理者本人の削除と、代理人そのものの指定・変更・解除はできません。
      </p>
      {isSystemAdmin ? (
        <label className="text-base font-bold text-stone-900" htmlFor="deputy-select">
          代理人を選ぶ
          <select
            id="deputy-select"
            value={deputy?.id ?? ""}
            onChange={(event) => change(event.target.value)}
            className="mt-1 h-14 w-full rounded-2xl border-2 border-stone-300 bg-white px-4 text-lg"
          >
            <option value="">代理人を外す</option>
            {candidates.map((member) => (
              <option key={member.id} value={member.id}>
                {displayName(member)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-base leading-relaxed text-stone-700">
          いまの代理人：{deputy ? displayName(deputy) : "指定されていません"}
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

function MonthlyApproverSection() {
  const { currentUser, members, today, monthlyApprovers, setMonthlyApprover } = useApp();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const approver = monthlyApprovers.find(
    (item) => item.year === today.year && item.month === today.month,
  );
  const officers = members.filter((member) => member.boardOfficer && !member.office);
  const isSystemAdmin = Boolean(currentUser?.systemAdmin);

  function change(value: string) {
    const result = setMonthlyApprover(today.year, today.month, value || null);
    setMessage(
      result.ok
        ? {
            text: value
              ? "今月の承認担当を保存しました。"
              : "今月の承認担当を外しました。",
            ok: true,
          }
        : { text: result.reason, ok: false },
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">
        今月の立て替え承認担当（{monthTitle(today.year, today.month)}）
      </h3>
      <p className="text-base leading-relaxed text-stone-700">
        月末ごろの承認日に、立て替えの申請と領収書の写真を確認して承認する理事会役員を1名決めます。承認担当が決まっていない月は、理事会役員の誰でも承認できます。承認された分だけ、管理会社を通じて精算します。承認担当者の報酬は月3,000円で、承認担当が決まっている月は集計の月の合計に入ります。
      </p>
      {isSystemAdmin ? (
        <label className="text-base font-bold text-stone-900" htmlFor="approver-select">
          承認担当を選ぶ
          <select
            id="approver-select"
            value={approver?.memberId ?? ""}
            onChange={(event) => change(event.target.value)}
            className="mt-1 h-14 w-full rounded-2xl border-2 border-stone-300 bg-white px-4 text-lg"
          >
            <option value="">まだ決めない</option>
            {officers.map((member) => (
              <option key={member.id} value={member.id}>
                {displayName(member)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-base leading-relaxed text-stone-700">
          今月の承認担当：
          {approver
            ? displayName(members.find((member) => member.id === approver.memberId) ?? {
                room: "",
                name: "削除された住人",
              })
            : "決まっていません"}
        </p>
      )}
      {officers.length === 0 ? (
        <p className="text-base leading-relaxed text-stone-700">
          理事会役員がまだいません。先に誰かを理事会役員にしてください。
        </p>
      ) : null}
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

function WeekdayAssignmentSection() {
  const {
    members,
    today,
    weekdayAssignments,
    setWeekdayAssignments,
    copyWeekdayAssignments,
  } = useApp();
  const target = addMonths(today.year, today.month, 1);
  const saved = assignmentsForMonth(weekdayAssignments, target.year, target.month);
  const [draft, setDraft] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    for (const item of saved) initial[item.weekday] = item.memberId;
    return initial;
  });
  const [savedOnce, setSavedOnce] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  // 曜日担当は管理人の中から選ぶ。理事会役員は管理人ではないので候補に出ない。
  const candidates = members.filter((member) => !member.office && !member.boardOfficer);

  function pick(weekday: WorkWeekday, memberId: string) {
    setDraft((current) => ({ ...current, [weekday]: memberId }));
    setSavedOnce(false);
  }

  function save() {
    const result = setWeekdayAssignments(
      target.year,
      target.month,
      WORK_WEEKDAYS.map((weekday) => ({
        weekday,
        memberId: draft[weekday] || null,
      })),
    );
    setMessage(
      result.ok
        ? { text: `${monthTitle(target.year, target.month)}の曜日担当を保存しました。`, ok: true }
        : { text: result.reason, ok: false },
    );
    if (result.ok) setSavedOnce(true);
  }

  function copyPrevious() {
    const result = copyWeekdayAssignments(target.year, target.month);
    setMessage(
      result.ok
        ? { text: "前の月の曜日担当を写しました。内容を確認して保存してください。", ok: false }
        : { text: result.reason, ok: false },
    );
    if (result.ok) {
      const previous = addMonths(target.year, target.month, -1);
      const copied = assignmentsForMonth(weekdayAssignments, previous.year, previous.month);
      const next: Record<number, string> = {};
      for (const item of copied) next[item.weekday] = item.memberId;
      setDraft(next);
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[#efe3d4] bg-white p-4">
      <h3 className="text-xl font-bold text-stone-950">
        翌月の曜日担当（{monthTitle(target.year, target.month)}）
      </h3>
      <p className="text-base leading-relaxed text-stone-700">
        月末に、翌月の曜日ごとの担当者を選びます。選んだ曜日のすべての日に、その人が入ります。月ごとに選び直すので、来月は別の曜日に変えられます。すでに担当が決まっている日や、交代を募集している日は上書きしません。
      </p>
      {WORK_WEEKDAYS.map((weekday) => (
        <label
          key={weekday}
          className="text-base font-bold text-stone-900"
          htmlFor={`weekday-${weekday}`}
        >
          {WORK_WEEKDAY_LABELS[weekday]}
          <select
            id={`weekday-${weekday}`}
            value={draft[weekday] ?? saved.find((item) => item.weekday === weekday)?.memberId ?? ""}
            onChange={(event) => pick(weekday, event.target.value)}
            className="mt-1 h-14 w-full rounded-2xl border-2 border-stone-300 bg-white px-4 text-lg"
          >
            <option value="">まだ決めない</option>
            {candidates.map((member) => (
              <option key={member.id} value={member.id}>
                {displayName(member)}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="min-h-14 rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
          onClick={save}
        >
          曜日担当を保存する
        </button>
        <button
          type="button"
          className="min-h-14 rounded-2xl border-2 border-stone-300 bg-white text-lg font-bold text-stone-900"
          onClick={copyPrevious}
        >
          前の月の曜日担当を写す
        </button>
      </div>
      {savedOnce ? (
        <p className="text-base font-bold text-[#2a5646]" role="status">
          保存しました。カレンダーに担当が入っています。
        </p>
      ) : null}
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
