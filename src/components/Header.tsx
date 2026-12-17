"use client";

import { Building } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { memberLabel } from "@/lib/members";

export function Header() {
  const { currentUser, members, switchUser, resetDemo } = useApp();
  if (!currentUser) return null;

  return (
    <header className="border-b border-[#efe3d4] bg-[#fffaf6] px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#d7efe4] text-[#2a5646]">
          <Building aria-hidden size={24} />
        </span>
        <div>
          <p className="text-xl font-bold leading-tight text-stone-950">みんなできれい</p>
          <p className="text-base text-stone-700">
            {currentUser.office
              ? "管理会社として見ています"
              : currentUser.systemAdmin
                ? "システム管理者として見ています"
                : currentUser.deputySystemAdmin
                  ? "システム管理代理人として見ています"
                  : currentUser.boardOfficer
                    ? "理事会役員として見ています"
                    : currentUser.role === "admin"
                      ? "管理者として見ています"
                      : "管理人として見ています"}
          </p>
        </div>
      </div>
      <label className="mt-3 block text-base font-bold text-stone-900" htmlFor="current-user">
        今のユーザー（デモ用）
        <select
          id="current-user"
          className="mt-1 h-12 w-full rounded-xl border-2 border-stone-300 bg-white px-3 font-medium"
          value={currentUser.id}
          onChange={(event) => switchUser(event.target.value)}
        >
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {memberLabel(member)}
            </option>
          ))}
        </select>
      </label>
      {currentUser.office ? null : (
        <button
          type="button"
          className="mt-2 text-base font-bold text-[#4a6890] underline decoration-2 underline-offset-4"
          onClick={() => {
            const agreed = window.confirm(
              "サンプルのシフトに戻します。担当やメモ、曜日担当の変更は消えます。確定済みの月はそのままです。",
            );
            if (agreed) resetDemo();
          }}
        >
          サンプルのシフトに戻す
        </button>
      )}
    </header>
  );
}
