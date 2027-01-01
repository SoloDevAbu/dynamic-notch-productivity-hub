import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { day, usePersonal } from "./api";
import { range, shift } from "./dates";
import "./due.css";

const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const month = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

export function DueField({ wall, change }: { wall: string; change: (wall: string) => void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLDialogElement>(null);
  const monday = usePersonal((s) => s.prefs.monday);
  const [host, open] = useState<Element | null>(null);
  const [date, select] = useState(new Date());
  const [time, edit] = useState("");
  const close = () => {
    open(null);
    trigger.current?.focus();
  };
  useEffect(() => {
    if (!host) return;
    const dismiss = (event: Event) => {
      const node = event.target as Node;
      if (!trigger.current?.contains(node) && !picker.current?.contains(node)) open(null);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      open(null);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    document.addEventListener("keydown", onEscape, true);
    picker.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      document.removeEventListener("keydown", onEscape, true);
    };
  }, [host]);
  function toggle() {
    if (host) return close();
    // Keep the wall-clock string independent of timezone/DST conversion.
    const next = new Date(Date.now() + 3600000);
    select(wall ? new Date(`${wall.slice(0, 10)}T12:00`) : next);
    edit(wall ? wall.slice(11, 16) : `${String(next.getHours()).padStart(2, "0")}:00`);
    open(trigger.current?.closest(".panel") ?? null);
  }
  function moveMonth(n: number) {
    const year = date.getFullYear(),
      m = date.getMonth() + n;
    select(new Date(year, m, Math.min(date.getDate(), new Date(year, m + 1, 0).getDate())));
  }
  const days = host ? range(date, "Month", monday).days : [];
  const today = day(new Date());
  return (
    <div className="due-field">
      <input
        aria-label="Due"
        type="datetime-local"
        value={wall}
        onChange={(e) => change(e.target.value)}
      />
      <button
        type="button"
        ref={trigger}
        aria-label="Choose due date"
        aria-haspopup="dialog"
        aria-expanded={!!host}
        onClick={toggle}
      >
        <CalendarDays />
      </button>
      {host &&
        createPortal(
          <dialog className="due-calendar" open ref={picker} aria-label="Reminder date and time">
            <div className="due-month">
              <button type="button" aria-label="Previous month" onClick={() => moveMonth(-1)}>
                <ChevronLeft />
              </button>
              <strong aria-live="polite">{month.format(date)}</strong>
              <button type="button" aria-label="Next month" onClick={() => moveMonth(1)}>
                <ChevronRight />
              </button>
            </div>
            <div className="month-grid">
              {days.slice(0, 7).map((d) => (
                <small key={day(d)}>{weekday.format(d)}</small>
              ))}
              {days.map((d) => {
                const key = day(d),
                  active = key === day(date);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-label={key}
                    data-out={d.getMonth() !== date.getMonth()}
                    data-today={key === today}
                    aria-pressed={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => select(d)}
                    onKeyDown={(e) => {
                      const delta = new Map([
                        ["ArrowLeft", -1],
                        ["ArrowRight", 1],
                        ["ArrowUp", -7],
                        ["ArrowDown", 7],
                      ]).get(e.key);
                      if (!delta) return;
                      e.preventDefault();
                      select(shift(d, delta));
                      requestAnimationFrame(() =>
                        picker.current
                          ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
                          ?.focus(),
                      );
                    }}
                  >
                    {d.getDate()}
                  </button>
                );
              })}
            </div>
            <div className="due-actions">
              <button type="button" onClick={() => select(new Date())}>
                Today
              </button>
              <input
                aria-label="Due time"
                type="time"
                value={time}
                onChange={(e) => edit(e.target.value)}
              />
              <button
                type="button"
                onClick={() => {
                  change("");
                  close();
                }}
              >
                Clear
              </button>
              <button
                type="button"
                className="accept"
                disabled={!time}
                onClick={() => {
                  change(`${day(date)}T${time}`);
                  close();
                }}
              >
                Done
              </button>
            </div>
          </dialog>,
          host,
        )}
    </div>
  );
}
