"use client";

import { useState } from "react";
import { useApp } from "@/context/AppContext";
import { displayName } from "@/lib/members";

/** 自分のメールアドレスの登録・変更。ほかの人のメールアドレスは、ここでは変えられない。 */
export function EmailSettingsSection() {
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
