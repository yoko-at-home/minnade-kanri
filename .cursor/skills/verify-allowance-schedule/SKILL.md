---
name: verify-allowance-schedule
description: "担当1回6,000円、午後の立会いは枠ごとに+5,000円、稼働日の承認は月1回3,000円で、管理者手当は無いことを実コードで確かめる。dayPay、summarizeMonth、approvalRewardsForMonth を変更するときに使う。"
---

# 報酬は担当回数と午後の立会いと、稼働日の承認だけ

管理者手当はない。担当1回は 6,000 円。午後の立会いがある日は、埋まった枠それぞれに 5,000 円を足す。稼働日の承認ボタンを押した人に、その月 1 回だけ 3,000 円が付く。経費の承認には報酬はない。

ここが壊れると、確定した給与と CSV の金額がずれる。

## 対象

- `src/lib/schedule.ts` の `dayPay`、`BASE_REWARD`、`AFTERNOON_ATTENDANCE_BONUS`
- `src/lib/summary.ts` の `summarizeMonth`、`summaryCsv`
- `src/lib/expenses.ts` の `approvalRewardsForMonth`、`APPROVAL_REWARD`

以前このチェックが見ていた管理者手当（`scheduleAllowanceFromNextMonth` など）は、コードから削除済み。このスキルは、その代わりの報酬を見る。

同期コミット: `035539e` 時点の上記関数と一致。それより新しい変更がこれらのファイルにあるときは、先にコードとこのスキルを読み比べる。性質が違っていたら、チェックを緑のままにしない。意図した変更だと分かってから性質と `scripts/check-allowance-schedule.mjs` を直し、もう一度通し、そのあとでこのコミット番号を進める。

## 実行

リポジトリのルートで:

```sh
node scripts/check-allowance-schedule.mjs
```

Node 20 と、依存関係の TypeScript 5.9.3 を使う。成功は `pay rules:` で終了コード 0。失敗は終了コード 1。

このチェックは TLA+ ではない。`/statechart` は使わない。

## 範囲

- 午後の立会いの有無と、1枠・2枠の空きと担当の組み合わせ
- お休みの日は報酬に入らない
- 承認報酬は、承認した月に 3,000 円が 1 件。別の月には付かない。担当の報酬には混ぜない
- 自分の給与CSVには承認報酬を出さない。全員分のCSVだけ、承認者の部屋と名前と 3,000 円を出し、月の合計に足す
- 給与CSVの立替経費は、その月の承認済みと精算済みだけ。未承認は足さない。支払い合計は報酬と立替経費（全員分は承認報酬も）の合計

画面、確定済みの月の保存、理事会役員の操作は見ていない。

## 失敗の読み方

`confirmedPay` や `pay` が期待と違うときは、`dayPay` か `summarizeMonth` の金額が変わっている。承認の配列が違うときは、`approvalRewardsForMonth` が月を取り違えているか、金額が 3,000 円でない。

製品コードを、通すためだけに直さない。意図した仕様変更のときは、このスキルの文とスクリプトの断言を先に新しい金額へ変える。
