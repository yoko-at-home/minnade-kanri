import type { Member, MemberProfile, Role } from "@/lib/types";

export const PASSPHRASE = "1234";

export const DEFAULT_ROSTER: MemberProfile[] = [
  {
    id: "iwasaki",
    room: "306",
    name: "岩崎",
    systemAdmin: true,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "funamoto",
    room: "309",
    name: "船本",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "morimoto",
    room: "20x",
    name: "▲▲",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "matsuura",
    room: "505",
    name: "松谷",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: false,
    office: false,
  },
  {
    id: "office",
    room: "管理会社",
    name: "担当",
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
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: true,
    office: false,
  },
  {
    id: "officer-auditor",
    room: "理事会",
    name: "監事",
    systemAdmin: false,
    deputySystemAdmin: false,
    boardOfficer: true,
    office: false,
  },
  {
    id: "officer-treasurer",
    room: "理事会",
    name: "会計",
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
  morimoto: "resident",
  matsuura: "admin",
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
    const fallback = DEFAULT_ROSTER.find((item) => item.id === entry.id);
    roster.push({
      id: entry.id.trim(),
      room: entry.room.trim().slice(0, 10),
      name: entry.name.trim().slice(0, 20),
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
