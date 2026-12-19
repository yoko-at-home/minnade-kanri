import type { Member, MemberProfile, Role } from "@/lib/types";

export const PASSPHRASE = "1234";

export const DEFAULT_ROSTER: MemberProfile[] = [
  {
    id: "iwasaki",
    room: "306",
    name: "岩崎",
    email: "",
    systemAdmin: true,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "funamoto",
    room: "309",
    name: "舩本",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "matsuura",
    room: "502",
    name: "松谷",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "office",
    room: "管理会社",
    name: "担当",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: true,
  },
  // 理事会役員は管理人ではない。見本の三役（名前・部屋は仮のもの。システム管理者が管理画面で直す）。
  {
    id: "officer-president",
    room: "理事会",
    name: "理事長",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: true,
    office: false,
  },
  {
    id: "officer-auditor",
    room: "理事会",
    name: "監事",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: true,
    office: false,
  },
  {
    id: "officer-treasurer",
    room: "理事会",
    name: "会計",
    email: "",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: true,
    office: false,
  },
];

/** 日付を直せる管理者の人数。システム管理者はこの数に入らない。 */
export const ADMIN_LIMIT = 2;

const DEFAULT_ROLE_BY_ID: Record<string, Role> = {
  iwasaki: "resident",
  funamoto: "resident",
};

export const DEFAULT_ROLES: Record<string, Role> = Object.fromEntries(
  DEFAULT_ROSTER.map((entry) => [entry.id, DEFAULT_ROLE_BY_ID[entry.id] ?? "resident"]),
);

function isProfile(value: unknown): value is MemberProfile {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<MemberProfile>;
  return (
    typeof record.id === "string" &&
    record.id.trim().length > 0 &&
    typeof record.room === "string" &&
    record.room.trim().length > 0 &&
    typeof record.name === "string" &&
    record.name.trim().length > 0 &&
    typeof record.systemAdmin === "boolean"
  );
}

/** 保存済みの名簿を整える。空のときだけ初期の名簿に戻す。システム管理者と管理会社は欠けていれば戻す。 */
export function normalizeRoster(value: unknown): MemberProfile[] {
  const saved = Array.isArray(value) ? value.filter(isProfile) : [];
  if (saved.length === 0) return DEFAULT_ROSTER.map((entry) => ({ ...entry }));

  const roster: MemberProfile[] = [];
  const seen = new Set<string>();
  for (const entry of saved) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    // 削除した見本ユーザー（20x ▲▲）は、保存済みの名簿からも落とす。
    if (
      entry.id === "morimoto" ||
      (entry.room.trim() === "20x" && entry.name.trim() === "▲▲")
    ) {
      continue;
    }
    // 松谷さんの部屋は 505 から 502 に直す（id は変えないので担当は引き継がれる）。
    const isMatsuura =
      entry.id === "matsuura" ||
      (entry.name.trim() === "松谷" && entry.room.trim() === "505");
    // 舩本さんの名前は、保存済みの「船本」から直す（id は変えないので担当は引き継がれる）。
    const savedName = entry.name.trim();
    const name =
      entry.id === "funamoto" && savedName === "船本" ? "舩本" : savedName.slice(0, 20);
    const fallback = DEFAULT_ROSTER.find((item) => item.id === entry.id);
    roster.push({
      id: entry.id.trim(),
      room: isMatsuura ? "502" : entry.room.trim().slice(0, 10),
      name,
      email: normalizeEmail(entry.email),
      systemAdmin: fallback?.systemAdmin ?? false,
      deputySystemAdmin: typeof entry.deputySystemAdmin === "boolean" ? entry.deputySystemAdmin : false,
      boardOfficer: typeof entry.boardOfficer === "boolean" ? entry.boardOfficer : false,
      office: fallback?.office ?? false,
    });
  }
  for (const entry of DEFAULT_ROSTER) {
    // システム管理者・管理会社・見本の理事会役員は、欠けていれば戻す。
    if (!entry.systemAdmin && !entry.office && !entry.boardOfficer) continue;
    if (seen.has(entry.id)) continue;
    if (entry.systemAdmin) roster.unshift({ ...entry });
    else roster.push({ ...entry });
  }
  return roster;
}

export function normalizeRoles(value: unknown, roster: MemberProfile[]): Record<string, Role> {
  const record =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const roles: Record<string, Role> = {};
  for (const entry of roster) {
    // 松谷さんの管理者ロールは外す。ほかの人と同じ、ただの管理人にする。
    if (
      entry.id === "matsuura" ||
      (entry.name === "松谷" && (entry.room === "502" || entry.room === "505"))
    ) {
      roles[entry.id] = "resident";
      continue;
    }
    const role = record[entry.id];
    if (role === "admin" || role === "resident") {
      roles[entry.id] = role;
      continue;
    }
    roles[entry.id] = DEFAULT_ROLE_BY_ID[entry.id] === "admin" ? "admin" : "resident";
  }
  return roles;
}

export function memberFrom(profile: MemberProfile, roles: Record<string, Role>): Member {
  return {
    ...profile,
    role: roles[profile.id] === "admin" ? "admin" : "resident",
  };
}

export function membersFrom(roster: MemberProfile[], roles: Record<string, Role>): Member[] {
  return roster.map((profile) => memberFrom(profile, roles));
}

export type MemberEdits = {
  room: string;
  name: string;
};

export function profileError(
  edits: MemberEdits,
  roster: MemberProfile[],
  ignoreId?: string,
  /** 理事会役員のように、同じ部屋表示を複数人で使うときは重複チェックをしない。 */
  allowDuplicateRoom?: boolean,
): string | null {
  const roomText = edits.room.trim();
  const nameText = edits.name.trim();
  if (!roomText || !nameText) return "部屋と名前を入れてください。";
  if (roomText.length > 10) return "部屋は10文字までです。";
  if (nameText.length > 20) return "名前は20文字までです。";
  if (!allowDuplicateRoom) {
    const duplicated = roster.some((entry) => entry.id !== ignoreId && entry.room === roomText);
    if (duplicated) return "その部屋はすでに登録されています。";
  }
  return null;
}

function roomSortKey(room: string): number {
  const digits = room.match(/\d+/);
  return digits ? Number(digits[0]) : Number.POSITIVE_INFINITY;
}

/** 管理画面の並び。部屋番号の若い順。番号の無い人はその次。理事会役員は末尾。 */
export function manageMemberOrder<T extends { room: string; boardOfficer: boolean }>(
  members: readonly T[],
): T[] {
  return members
    .map((member, index) => ({ member, index }))
    .sort((left, right) => {
      if (left.member.boardOfficer !== right.member.boardOfficer) {
        return left.member.boardOfficer ? 1 : -1;
      }
      const room = roomSortKey(left.member.room) - roomSortKey(right.member.room);
      if (room !== 0) return room;
      const label = left.member.room.localeCompare(right.member.room, "ja");
      if (label !== 0) return label;
      return left.index - right.index;
    })
    .map((item) => item.member);
}

export function displayName(member: Pick<Member, "room" | "name"> & { office?: boolean }): string {
  if (member.office) return "管理会社";
  return `${member.room} ${member.name}`;
}

export function memberLabel(member: Member): string {
  if (member.office) return "管理会社";
  const marks: string[] = [];
  if (member.systemAdmin) marks.push("システム管理者");
  if (member.deputySystemAdmin) marks.push("システム管理代理人");
  if (member.boardOfficer) marks.push("理事会役員");
  if (member.role === "admin") marks.push("管理者");
  if (marks.length === 0) return displayName(member);
  return `${displayName(member)}（${marks.join("・")}）`;
}

/** メールアドレスの形。空のときは未登録として扱う。 */
export function emailError(email: string): string | null {
  const text = email.trim();
  if (!text) return null;
  if (text.length > 100) return "メールアドレスは100文字までです。";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
    return "メールアドレスの形を確認してください。";
  }
  return null;
}

export function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") return "";
  const text = value.trim().slice(0, 100);
  return emailError(text) ? "" : text;
}

/** 承認のメールの宛先：管理会社と理事会役員（三役）。メールアドレスが未登録の人も含める。 */
export function approvalRecipients(
  members: readonly Member[],
): { id: string; label: string; email: string }[] {
  return members
    .filter((member) => member.office || member.boardOfficer)
    .map((member) => ({
      id: member.id,
      label: member.office ? "管理会社" : displayName(member),
      email: member.email,
    }));
}
