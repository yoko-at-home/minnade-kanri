import type { StoredState } from "@/lib/types";

/**
 * フェーズ1の保存先。フェーズ2ではこのファイルだけを Firestore 実装に差し替える。
 * 入出力は StoredState（ユーザーIDと日付キーのシフト）のままにする。
 */
const STORAGE_KEY = "minnade-kanri:v2";

export type ShiftStore = {
  load(): StoredState | null;
  save(state: StoredState): void;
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
    } catch (error) {
      // 容量を超えたとき（領収書の写真を入れすぎたときなど）は、画面を落とさず警告だけにする。
      // 申請時の容量チェックが先に防ぐのが本筋で、ここは最後の砦。
      console.warn("保存できませんでした。容量を超えている可能性があります。", error);
    }
  },
  clear() {
    window.localStorage.removeItem(STORAGE_KEY);
  },
};
