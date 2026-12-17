"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { GarbageBadge } from "@/components/GarbageBadge";
import { useApp } from "@/context/AppContext";
import { displayName, memberLabel } from "@/lib/members";
import { dayPay, formatLongDate, formatYen, GARBAGE_META, parseDateKey } from "@/lib/schedule";
import type { ActionResult } from "@/lib/types";

export function ShiftModal({
  dateKey,
  onClose,
}: {
  dateKey: string;
  onClose: () => void;
}) {
  const app = useApp();
  const day = app.getShift(dateKey);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const date = parseDateKey(dateKey);
  const off = day.garbageType === "off";
  const meta = GARBAGE_META[day.garbageType];
  const handover = app.previousHandover(dateKey);
  const isManager = Boolean(app.currentUser && !app.currentUser.boardOfficer && !app.currentUser.office);
  const officerOnly = Boolean(app.currentUser?.boardOfficer && !app.currentUser?.systemAdmin);
  // 管理会社は見るだけ。「この日を担当する」は出さない。
  const officeOnly = Boolean(app.currentUser?.office && !app.currentUser?.systemAdmin);
  const mine = day.slots.some((slot) => slot.assigneeId === app.currentUser?.id);
  const locked = app.isMonthConfirmed(date.getFullYear(), date.getMonth());
  const canSetCapacity = Boolean(
    app.currentUser &&
      !locked &&
      (app.currentUser.systemAdmin ||
        (!app.currentUser.boardOfficer && !app.currentUser.office)),
  );

  const [note, setNote] = useState(day.note);
  const [memo, setMemo] = useState(day.handover);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState("");
  const [noteNotice, setNoteNotice] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  function report(result: ActionResult, success: string) {
    if (result.ok) {
      setMessage("");
      setSaved(success);
      return;
    }
    setSaved("");
    setMessage(result.reason);
  }

  function saveNote() {
    const result = app.setNote(dateKey, note);
    if (!result.ok) {
      setNoteNotice("");
      report(result, "");
      return;
    }
    setMessage("");
    setSaved("");
    setNoteNotice("備考を保存しました");
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="mt-auto! mr-0! mb-0! ml-0! h-fit max-h-[92dvh] w-full! max-w-none! overflow-y-auto rounded-t-3xl border-0 bg-[#fffaf6] p-5 text-stone-950 shadow-2xl backdrop:bg-stone-950/50 sm:m-auto! sm:max-w-md! sm:rounded-3xl"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-2xl font-bold text-stone-950">
              {formatLongDate(date)}
            </h2>
            <p className="mt-1 text-base text-stone-700">{meta.detail}</p>
          </div>
          <button
            type="button"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-stone-300 bg-white"
            onClick={onClose}
            aria-label="閉じる"
          >
            <X aria-hidden size={26} />
          </button>
        </div>

        {off ? (
          <p className="mt-6 text-lg leading-relaxed text-stone-800">
            日曜・月曜はお休みです。担当は入りません。
          </p>
        ) : (
          <div className="mt-5 flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <GarbageBadge type={day.garbageType} />
              <p className="text-lg font-bold text-[#4a6890]">{formatYen(dayPay(day))}</p>
              {day.afternoonAttendance ? (
                <p className="rounded-full bg-[#4a6890] px-3 py-1 text-base font-bold text-white">
                  午後の立会いあり ＋5,000円
                </p>
              ) : null}
            </div>
            {locked ? (
              <p className="rounded-2xl bg-[#f6e3a1] px-4 py-3 text-base leading-relaxed font-bold text-[#6a5214]">
                この月の報酬は確定済みです。担当は変更できません。
              </p>
            ) : null}

            <section className="rounded-2xl bg-white p-4">
              <h3 className="text-base font-bold text-stone-700">備考・立ち会い</h3>
              <p className="mt-1 text-lg leading-relaxed text-stone-950">
                {day.note || "備考はありません"}
              </p>
            </section>

            <section className="rounded-2xl bg-white p-4">
              <h3 className="text-base font-bold text-stone-700">前日からの申し送り</h3>
              {handover ? (
                <>
                  <p className="mt-1 text-base text-stone-700">
                    {handover.label}
                    {handover.names ? `　${handover.names}` : ""}
                  </p>
                  <p className="mt-1 text-lg leading-relaxed text-stone-950">{handover.text}</p>
                </>
              ) : (
                <p className="mt-1 text-lg text-stone-800">申し送りはありません</p>
              )}
            </section>

            <section className="flex flex-col gap-3">
              <h3 className="text-base font-bold text-stone-700">担当</h3>
              {day.slots.map((slot, index) => {
                const slotKey = slot.assigneeId ?? (slot === day.slots[0] ? "first-open" : "second-open");
                const member = app.members.find((item) => item.id === slot.assigneeId);
                const isMine = slot.assigneeId === app.currentUser?.id;
                const canClaim =
                  !day.slots.some((item) => item.assigneeId === app.currentUser?.id) &&
                  (!slot.assigneeId || slot.seekingReplacement);
                return (
                  <div key={slotKey} className="rounded-2xl border-2 border-[#efe3d4] bg-white p-4">
                    <p className="text-base font-bold text-stone-700">
                      {day.capacity === 2 ? `${index + 1}枠目` : "この日の担当"}
                    </p>
                    <p className="mt-1 text-xl font-bold text-stone-950">
                      {member ? displayName(member) : "空き枠（募集中）"}
                    </p>
                    {slot.seekingReplacement ? (
                      <p className="mt-2 inline-flex rounded-full bg-orange-600 px-3 py-1 text-base font-bold text-white">
                        交代してください🙏
                      </p>
                    ) : null}
                    {canClaim && !locked && !officerOnly && !officeOnly ? (
                      <button
                        type="button"
                        className="mt-3 h-14 w-full rounded-2xl bg-[#d7efe4] text-lg font-bold text-[#2a5646]"
                        onClick={() =>
                          report(
                            app.claim(dateKey, index),
                            slot.seekingReplacement ? "交代の担当が決まりました" : "この日の担当が決まりました",
                          )
                        }
                      >
                        {slot.seekingReplacement ? "交代で担当する" : "この日を担当する"}
                      </button>
                    ) : null}
                    {isMine && !locked ? (
                      <button
                        type="button"
                        className="mt-3 h-14 w-full rounded-2xl border-2 border-orange-700 bg-orange-50 text-lg font-bold text-orange-800"
                        onClick={() =>
                          report(
                            app.toggleReplacement(dateKey, index),
                            slot.seekingReplacement
                              ? "交代の募集を取り消しました"
                              : "交代を募集しました。決まるまで担当はあなたのままです",
                          )
                        }
                      >
                        {slot.seekingReplacement
                          ? "交代の募集を取り消す"
                          : "交代を募集する（キャンセル）"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </section>

            {canSetCapacity ? (
              <section className="rounded-2xl bg-white p-4">
                <SwitchRow
                  label="複数名で担当する（2名体制・台風の翌日など）"
                  pressed={day.capacity === 2}
                  onClick={() =>
                    report(
                      app.setCapacity(dateKey, day.capacity === 2 ? 1 : 2),
                      day.capacity === 2 ? "募集を1名に戻しました" : "募集を2名にしました",
                    )
                  }
                />
                <p className="mt-2 text-base leading-relaxed text-stone-700">
                  2名にすると、もう1枠の空きが増えます。2枠目に担当者がいる間は1名に戻せません。
                </p>
              </section>
            ) : null}

            {mine && !locked ? (
              <section className="rounded-2xl bg-white p-4">
                <label className="text-base font-bold text-stone-900" htmlFor="handover">
                  申し送りメモを書く
                </label>
                <p className="mt-1 text-base leading-relaxed text-stone-700">
                  次の稼働日の人に伝わります。
                </p>
                <textarea
                  id="handover"
                  value={memo}
                  onChange={(event) => setMemo(event.target.value)}
                  placeholder="例：雨のため外掃除スキップしました"
                  className="mt-2 min-h-28 w-full rounded-2xl border-2 border-stone-300 p-3 text-base leading-relaxed"
                />
                <button
                  type="button"
                  className="mt-3 h-14 w-full rounded-2xl bg-[#dce8f6] text-lg font-bold text-[#3e5878]"
                  onClick={() => report(app.setHandover(dateKey, memo), "申し送りを保存しました")}
                >
                  申し送りを保存
                </button>
              </section>
            ) : null}

            {isManager && !locked ? (
              <div className="flex flex-col gap-3">
                <label className="text-base font-bold text-stone-900" htmlFor="manager-note">
                  備考の編集
                </label>
                <textarea
                  id="manager-note"
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setNoteNotice("");
                  }}
                  placeholder="例：10:00〜 消火栓点検の立ち会いあり"
                  className="min-h-28 w-full rounded-2xl border-2 border-stone-300 bg-white p-3 text-base leading-relaxed"
                />
                {noteNotice ? (
                  <p
                    role="status"
                    className="relative rounded-xl bg-[#d7efe4] px-3 py-2 text-base font-bold text-[#2a5646]"
                  >
                    <span
                      aria-hidden
                      className="absolute -top-2 left-6 block h-0 w-0 border-x-8 border-b-8 border-x-transparent border-b-[#d7efe4]"
                    />
                    {noteNotice}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="h-14 rounded-2xl bg-[#dce8f6] text-lg font-bold text-[#3e5878]"
                  onClick={saveNote}
                >
                  備考を保存
                </button>
                <SwitchRow
                  label="午後の立会いあり（＋5,000円・清掃は簡略化）"
                  pressed={day.afternoonAttendance}
                  onClick={() =>
                    report(
                      app.setAfternoonAttendance(dateKey, !day.afternoonAttendance),
                      day.afternoonAttendance
                        ? "午後の立会いを取り消しました"
                        : "午後の立会いを付けました。担当者は1人で対応します",
                    )
                  }
                />
                {day.slots.map((slot, index) => (
                  <label
                    key={slot.assigneeId ?? (slot === day.slots[0] ? "first-open" : "second-open")}
                    className="text-base font-bold text-stone-900"
                  >
                    代わりに担当者を決める
                    <select
                      className="mt-1 h-12 w-full rounded-xl border-2 border-stone-300 bg-white px-3 font-medium"
                      value={slot.assigneeId ?? ""}
                      onChange={(event) => {
                        const memberId = event.target.value || null;
                        report(
                          app.assign(dateKey, index, memberId),
                          memberId ? "担当者を入れました" : "空き枠に戻しました",
                        );
                      }}
                    >
                      <option value="">空き枠</option>
                      {app.members.filter((member) => !member.office && !member.boardOfficer).map((member) => (
                        <option key={member.id} value={member.id}>
                          {memberLabel(member)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}

            {saved ? (
              <output className="block text-base font-bold text-[#2a5646]">{saved}</output>
            ) : null}
            {message ? (
              <p className="text-base font-bold text-red-800" role="alert">
                {message}
              </p>
            ) : null}
          </div>
        )}
    </dialog>
  );
}

function SwitchRow({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={pressed}
      onClick={onClick}
      className="flex min-h-14 w-full items-center justify-between gap-4 rounded-2xl border-2 border-stone-300 bg-white px-4 py-3 text-left"
    >
      <span className="text-base font-bold text-stone-950">{label}</span>
      <span
        className={`relative h-8 w-14 shrink-0 rounded-full ${pressed ? "bg-[#cfe8dc]" : "bg-stone-200"}`}
      >
        <span
          className={`absolute top-1 h-6 w-6 rounded-full ${pressed ? "left-7 bg-[#2a5646]" : "left-1 bg-white"}`}
        />
      </span>
    </button>
  );
}
