"use client";

import { NotebookPen } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GarbageBadge } from "@/components/GarbageBadge";
import { MonthGrid } from "@/components/MonthGrid";
import { MonthSwitcher } from "@/components/MonthSwitcher";
import { ShiftModal } from "@/components/ShiftModal";
import { useApp } from "@/context/AppContext";
import { displayName } from "@/lib/members";
import { dayPay, formatMonthDay, formatYen, parseDateKey } from "@/lib/schedule";
import type { Member, ShiftDay } from "@/lib/types";

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

function slotIsOpen(day: ShiftDay): boolean {
  return day.slots.some((slot) => !slot.assigneeId || slot.seekingReplacement);
}

function cardClass(day: ShiftDay, todayKey: string): string {
  const base = "flex w-full flex-col gap-2 rounded-2xl border px-4 py-3 text-left";
  const today = day.date === todayKey;
  if (day.garbageType === "off") return `${base} border-stone-200 bg-stone-100`;
  if (slotIsOpen(day)) {
    return `${base} border-[#a9d4c2] bg-[#eef8f3] ${
      today ? "ring-2 ring-[#8fbfa8]" : ""
    }`;
  }
  return `${base} border-[#efe3d4] bg-white ${
    today ? "ring-2 ring-[#8fbfa8]" : ""
  }`;
}

function groupByWeek(
  days: ShiftDay[]
): { id: string; label: string; days: ShiftDay[] }[] {
  const groups: { id: string; days: ShiftDay[] }[] = [];
  for (const day of days) {
    const date = parseDateKey(day.date);
    const last = groups[groups.length - 1];
    if (!last || date.getDay() === 0)
      groups.push({ id: day.date, days: [day] });
    else last.days.push(day);
  }
  return groups.map((group) => {
    const start = parseDateKey(group.days[0].date);
    const end = parseDateKey(group.days[group.days.length - 1].date);
    const label =
      group.days.length === 1
        ? formatMonthDay(start)
        : `${formatMonthDay(start)} – ${formatMonthDay(end)}`;
    return { ...group, label };
  });
}

export function CalendarView() {
  const { currentUser, members, view, todayKey, shiftsForMonth } = useApp();
  const [monthView, setMonthView] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const closeShift = useCallback(() => setSelected(null), []);
  const weekNavRef = useRef<HTMLElement>(null);
  const [weekNavHeight, setWeekNavHeight] = useState(56);

  const monthDays = shiftsForMonth(view.year, view.month);
  const weeks = groupByWeek(monthDays);
  const jumpWeekId =
    (
      weeks.find((week) => week.days.some((day) => day.date === todayKey)) ??
      weeks[0]
    )?.id ?? "";
  const weekIds = weeks.map((week) => week.id).join("|");
  const [activeWeekId, setActiveWeekId] = useState(jumpWeekId);

  useEffect(() => {
    if (monthView || !weekIds) return;
    const nav = weekNavRef.current;
    if (!nav) return;
    const update = () => setWeekNavHeight(nav.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [monthView, weekIds]);

  useEffect(() => {
    if (monthView || !jumpWeekId) return;
    setTimeout(() => setActiveWeekId(jumpWeekId), 0);
    document
      .getElementById(`week-${jumpWeekId}`)
      ?.scrollIntoView({ block: "start" });
  }, [monthView, jumpWeekId]);

  useEffect(() => {
    if (monthView || !weekIds) return;
    const ids = weekIds.split("|");
    const markActiveWeek = () => {
      const line = weekNavHeight + 16;
      let current = ids[0] ?? "";
      for (const id of ids) {
        const section = document.getElementById(`week-${id}`);
        if (section && section.getBoundingClientRect().top <= line)
          current = id;
      }
      setActiveWeekId((previous) =>
        previous === current ? previous : current
      );
    };
    markActiveWeek();
    window.addEventListener("scroll", markActiveWeek, { passive: true });
    return () => window.removeEventListener("scroll", markActiveWeek);
  }, [monthView, weekIds, weekNavHeight]);

  const officerOnly = Boolean(currentUser?.boardOfficer && !currentUser?.systemAdmin);
  // 管理会社は見るだけ。担当に入る操作は出さない。
  const officeOnly = Boolean(currentUser?.office && !currentUser?.systemAdmin);
  if (officerOnly) {
    return (
      <p className="text-base leading-relaxed text-stone-700">
        理事会役員が行うのは、報酬集計での稼働日の承認だけです。
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <MonthSwitcher />
      <p className="text-base leading-relaxed text-stone-700">
        {officeOnly
          ? "管理会社は見るだけです。担当の変更はできません。名前は、部屋番号と担当が決まっている人です。"
          : monthView
            ? "ピンクの日は、担当が決まっていない日です。名前は、部屋番号と担当が決まっている人です。「空きあり」はもう1枠空いている日、「交代募集」は交代を募集している日です。基本は1日1人の担当で、必要な日は2人になります。"
            : "日付を押すと担当や報酬を確認できます。申し送りがある日は、その文が下に出ます。長い文は…を押すと全文が出ます。下へスクロールすると月末まで見られ、週を押すとその位置まで移動します。"}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <FilterButton pressed={monthView} onClick={() => setMonthView(true)}>
          月表示
        </FilterButton>
        <FilterButton pressed={!monthView} onClick={() => setMonthView(false)}>
          週（詳細）表示
        </FilterButton>
      </div>
      {monthView ? (
        <MonthGrid
          days={monthDays}
          todayKey={todayKey}
          members={members}
          onSelect={setSelected}
        />
      ) : weeks.length > 0 ? (
        <>
          <nav
            ref={weekNavRef}
            aria-label="週"
            className="sticky top-0 z-10 -mx-4 bg-[#fffaf6] px-4 py-2"
          >
            <div
              className={`grid gap-1 ${weeks.length > 5 ? "grid-cols-3" : ""}`}
              style={
                weeks.length > 5
                  ? undefined
                  : {
                      gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
                    }
              }
            >
              {weeks.map((week, index) => {
                const active = week.id === activeWeekId;
                return (
                  <a
                    key={week.id}
                    href={`#week-${week.id}`}
                    aria-current={active ? "true" : undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      document
                        .getElementById(`week-${week.id}`)
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                    }}
                    className={`flex min-h-12 items-center justify-center rounded-t-xl rounded-b-none px-0.5 text-base font-bold whitespace-nowrap ${
                      active
                        ? "bg-[#f8d5e2] text-[#7a3d55]"
                        : "bg-stone-200 text-stone-900"
                    }`}
                  >
                    {index + 1}週目
                  </a>
                );
              })}
            </div>
          </nav>
          <div className="flex flex-col gap-4">
            {weeks.map((week) => (
              <section
                key={week.id}
                id={`week-${week.id}`}
                aria-labelledby={`week-label-${week.id}`}
                style={{ scrollMarginTop: weekNavHeight + 8 }}
                className="flex flex-col gap-2"
              >
                <h3
                  id={`week-label-${week.id}`}
                  className="px-1 text-base font-bold text-stone-700"
                >
                  {week.label}
                </h3>
                {week.days.map((day) => (
                  <DayCard
                    key={day.date}
                    day={day}
                    todayKey={todayKey}
                    members={members}
                    onSelect={() => setSelected(day.date)}
                  />
                ))}
              </section>
            ))}
          </div>
        </>
      ) : null}
      {selected ? (
        <ShiftModal key={selected} dateKey={selected} onClose={closeShift} />
      ) : null}
    </div>
  );
}

function FilterButton({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`min-h-12 rounded-2xl px-4 text-base font-bold ${
        pressed ? "bg-[#9ebbe8] text-[#243e62]" : "bg-[#9ed4b8] text-[#1e4a38]"
      }`}
    >
      {children}
    </button>
  );
}

function HandoverPreview({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const fullRef = useRef<HTMLParagraphElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const full = fullRef.current;
    const line = lineRef.current;
    if (!full || !line) return;
    setTruncated(full.offsetHeight > line.offsetHeight + 1);
  }, [text]);

  const preview = (
    <>
      <span className="text-sm font-bold text-[#6a5214]">申し送り</span>
      <span className="relative block">
        <p
          ref={fullRef}
          aria-hidden
          className="invisible absolute inset-x-0 top-0 break-words whitespace-pre-wrap text-base leading-relaxed"
        >
          {text}
        </p>
        <p
          ref={lineRef}
          className={`break-words text-base leading-relaxed text-stone-900 ${
            open ? "whitespace-pre-wrap" : "line-clamp-1"
          }`}
        >
          {text}
        </p>
      </span>
      {!open && truncated ? (
        <span className="block text-base leading-none font-bold text-stone-500">...</span>
      ) : null}
    </>
  );

  if (!truncated && !open) {
    return <div className="flex flex-col gap-1 rounded-xl bg-[#fff8e4] px-3 py-2">{preview}</div>;
  }

  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((value) => !value)}
      className="flex flex-col gap-1 rounded-xl bg-[#fff8e4] px-3 py-2 text-left"
    >
      {preview}
    </button>
  );
}

function DayCard({
  day,
  todayKey,
  members,
  onSelect,
}: {
  day: ShiftDay;
  todayKey: string;
  members: Member[];
  onSelect: () => void;
}) {
  const date = parseDateKey(day.date);
  const off = day.garbageType === "off";

  return (
    <div className={cardClass(day, todayKey)}>
      <button
        type="button"
        className="flex w-full flex-col gap-2 text-left active:scale-[0.99]"
        onClick={onSelect}
      >
      <span className="flex items-start justify-between gap-3">
        <span className="flex items-baseline gap-2">
          <span
            className={`text-3xl font-bold ${
              off ? "text-stone-500" : "text-stone-950"
            }`}
          >
            {date.getDate()}
          </span>
          <span
            className={`text-lg font-bold ${
              off ? "text-stone-500" : "text-stone-800"
            }`}
          >
            {WEEKDAYS[date.getDay()]}
          </span>
          {day.date === todayKey ? (
            <span className="rounded-full bg-[#d7efe4] px-2 py-0.5 text-base font-bold text-[#2a5646]">
              今日
            </span>
          ) : null}
        </span>
        {off ? (
          <span className="text-base font-bold text-stone-500">お休み</span>
        ) : (
          <GarbageBadge type={day.garbageType} />
        )}
      </span>
      {off ? null : (
        <>
          <span className="flex flex-col gap-1">
            {day.slots.map((slot) => {
              const member = members.find(
                (item) => item.id === slot.assigneeId
              );
              return (
                <span
                  key={
                    slot.assigneeId ??
                    (slot === day.slots[0] ? "first-open" : "second-open")
                  }
                  className="flex flex-wrap items-center gap-2 text-lg"
                >
                  {member ? (
                    <span className="font-bold text-stone-950">
                      {displayName(member)}
                    </span>
                  ) : (
                    <span className="font-bold text-[#3d6b58]">
                      空き枠（募集中）
                    </span>
                  )}
                  {slot.seekingReplacement ? (
                    <span className="rounded-full bg-orange-600 px-2 py-0.5 text-base font-bold text-white">
                      交代してください🙏
                    </span>
                  ) : null}
                </span>
              );
            })}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-base">
            <span className="font-bold text-[#4a6890]">
              {formatYen(dayPay(day))}
            </span>
            {day.afternoonAttendance ? (
              <span className="rounded-full bg-[#4a6890] px-2 py-0.5 text-base font-bold text-white">
                午後立会い
              </span>
            ) : null}
            {day.note ? (
              <span className="inline-flex items-center gap-1 font-medium text-stone-700">
                <NotebookPen aria-hidden size={18} />
                備考あり
              </span>
            ) : null}
          </span>
        </>
      )}
      </button>
      {!off && day.handover ? <HandoverPreview text={day.handover} /> : null}
    </div>
  );
}
