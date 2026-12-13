"use client";

import { CalendarDays, Receipt, Settings, Shield, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";

/** 「管理」はログイン中の全員に表示する。労働報酬は「報酬集計」、立て替え経費は「経費精算」で分ける。 */
const items = [
  { href: "/", label: "カレンダー", icon: CalendarDays },
  { href: "/summary", label: "報酬集計", icon: Wallet },
  { href: "/expenses", label: "経費精算", icon: Receipt },
  { href: "/manage", label: "管理", icon: Shield },
];

/**
 * 理事会役員の下のボタンは、報酬集計 / 設定の2つ。経費精算は出さない
 * （役員は経費と関係がないため）。カレンダーと管理も出さない。
 * 管理の代わりに設定（メールアドレスだけ）を出す。
 * 管理会社の担当の下のボタンは、報酬集計 / 経費精算 / 設定の3つ。
 * システム管理者は、役員の枠を持っていても全員のボタンを使う。
 */
const officerItems = [
  { href: "/summary", label: "報酬集計", icon: Wallet },
  { href: "/settings", label: "設定", icon: Settings },
];

const officeItems = [
  { href: "/summary", label: "報酬集計", icon: Wallet },
  { href: "/expenses", label: "経費精算", icon: Receipt },
  { href: "/settings", label: "設定", icon: Settings },
];

export function BottomNav() {
  const pathname = usePathname();
  const { currentUser } = useApp();
  const isOfficer = Boolean(currentUser?.boardOfficer && !currentUser?.systemAdmin);
  const isOffice = Boolean(currentUser?.office && !currentUser?.systemAdmin);
  const visible = isOfficer ? officerItems : isOffice ? officeItems : items;

  return (
    <nav className="sticky bottom-0 z-20 border-t border-[#efe3d4] bg-white pb-[env(safe-area-inset-bottom)]">
      <ul
        className={
          visible.length > 3
            ? "grid grid-cols-4"
            : visible.length === 2
              ? "grid grid-cols-2"
              : "grid grid-cols-3"
        }
      >
        {visible.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-base font-bold ${
                  active ? "text-[#3d6b58]" : "text-stone-500"
                }`}
              >
                <Icon aria-hidden size={26} strokeWidth={2.25} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
