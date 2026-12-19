import type { StoredState } from "@/lib/types";

/**
 * フェーズ1の保存先。フェーズ2ではこのファイルだけを Firestore 実装に差し替える。
 * 入出力は StoredState（ユーザーIDと日付キーのシフト）のままにする。
 */
const STORAGE_KEY = "minnade-kanri:v2";

export type ShiftStore = {
  load(): StoredState | null;
  /** 保存できたら true。容量超過などで保存できなければ false（画面に理由を出す）。 */
  save(state: StoredState): boolean;
  clear(): void;
};

function isStoredState(value: unknown): value is StoredState {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<StoredState>;
  return record.version === 1 && typeof record.shifts === "object" && record.shifts !== null;
}

export const localShiftStore: ShiftStore = {
  load() {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      return isStoredState(parsed) ? parsed : null;
    } catch {
      return null;
    }
  },
  save(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      // 容量を超えたとき（領収書の写真を入れすぎたときなど）は、成功したように見せない。
      // 呼び出し側が画面に理由を出す。申請時の容量チェックが先に防ぐのが本筋で、ここは最後の砦。
      console.warn("保存できませんでした。容量を超えている可能性があります。", error);
      return false;
    }
  },
  clear() {
    window.localStorage.removeItem(STORAGE_KEY);
  },
};
