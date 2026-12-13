"use client";

import { EmailSettingsSection } from "@/components/EmailSettingsSection";
import { useApp } from "@/context/AppContext";

/** 設定タブ。理事会役員と管理会社の担当にだけ下のボタンに出す。メールアドレスの設定だけがある。 */
export function SettingsView() {
  const { currentUser } = useApp();

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-2xl font-bold text-stone-950">設定</h2>
      <p className="text-base leading-relaxed text-stone-700">
        ここでは、自分のメールアドレスだけを設定できます。ほかの設定はありません。
      </p>
      <EmailSettingsSection key={currentUser?.id ?? "none"} />
    </div>
  );
}
