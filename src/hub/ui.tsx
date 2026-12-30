import { useVisibleImage } from "../hub/images";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Pin,
  PinOff,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { engine } from "../engine/state";
import { failure, request, refresh, notify, type Item, type Module, type usePage } from "./api";

export function Tool({
  icon: Icon,
  label,
  click,
  active,
  children,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  click: () => void;
  active?: boolean;
  children?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={click}
      aria-pressed={active}
      disabled={disabled}
    >
      <Icon />
      {children}
    </button>
  );
}
export function SearchBox({
  label,
  q,
  set,
}: {
  label: string;
  q: string;
  set: (s: string) => void;
}) {
  return (
    <label className="find">
      <Search size={15} />
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={q}
        maxLength={240}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export function Pages({ page }: { page: ReturnType<typeof usePage> }) {
  return page.total > 40 ? (
    <div className="pager">
      <Tool
        icon={ChevronLeft}
        label="Previous"
        disabled={!page.offset}
        click={() => page.turn(page.offset - 40)}
      />
      {page.offset + 1}–{Math.min(page.offset + 40, page.total)} / {page.total}
      <Tool
        icon={ChevronRight}
        label="Next"
        disabled={page.offset + 40 >= page.total}
        click={() => page.turn(page.offset + 40)}
      />
    </div>
  ) : null;
}
export function Sheet({
  placement,
  children,
  close,
  title,
}: {
  children: ReactNode;
  close: () => void;
  title: string;
  placement?: "shelf" | "guide";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const release = engine.hold();
    // Modal dialogs live in the viewport's top layer. In preview the
    // viewport also contains the desktop, so center on the notch itself.
    const notch = placement && el.closest(".notch");
    const position = () => {
      if (!notch) return;
      const rect = notch.getBoundingClientRect();
      el.style.left = `${rect.left + rect.width / 2}px`;
      el.style.top = `${rect.top + rect.height / 2}px`;
      el.style.maxHeight = `${Math.max(0, rect.height - 20)}px`;
    };
    const observer = notch ? new ResizeObserver(position) : null;
    if (notch) {
      position();
      observer?.observe(notch);
      window.addEventListener("resize", position);
    }
    el.showModal();
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      el.close();
      release();
    };
  }, [placement]);
  return (
    <dialog
      className="options"
      data-placement={placement}
      onClick={(e) => {
        if (!placement || e.target !== e.currentTarget) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          close();
      }}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
    >
      <div className="tools">
        <strong>{title}</strong>
        <Tool icon={X} label="Close menu" click={close} />
      </div>
      {children}
    </dialog>
  );
}
export function mutate(op: "pin" | "remove", module: Module, id: string) {
  return request(op === "pin" ? { op, module, id } : { op, module, id, all: false })
    .then(() => {
      refresh();
      if (op === "remove") notify("Removed");
    })
    .catch(failure);
}
export function PinItem({ item, module }: { item: Item; module: Module }) {
  return (
    <Tool
      label={(item.pinned ? "Unpin " : "Pin ") + (item.title || item.kind)}
      icon={Pin}
      active={item.pinned}
      click={() => void mutate("pin", module, item.id)}
    />
  );
}
export function More({ open }: { open: () => void }) {
  return <Tool label="More actions" icon={Ellipsis} click={open} />;
}
export function Menu({
  item,
  module,
  close,
  children,
  remove,
}: {
  item: Item;
  module: Module;
  close: () => void;
  children?: ReactNode;
  remove?: () => void;
}) {
  const [confirm, set] = useState(false);
  return (
    <Sheet
      title={item.title || item.kind}
      close={close}
      placement={module === "shelf" ? "shelf" : undefined}
    >
      {confirm ? (
        <>
          <p>
            {module === "notes"
              ? "Delete this note permanently?"
              : "Remove the managed copy? The original stays in place."}
          </p>
          <button
            type="button"
            onClick={() => {
              close();
              if (remove) remove();
              else void mutate("remove", module, item.id);
            }}
          >
            Confirm removal
          </button>
        </>
      ) : (
        <>
          {children}
          <button
            type="button"
            onClick={() => {
              close();
              void mutate("pin", module, item.id);
            }}
          >
            {item.pinned ? <PinOff /> : <Pin />}
            {item.pinned ? "Unpin" : "Pin"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (module === "notes" || item.managed) set(true);
              else {
                close();
                void mutate("remove", module, item.id);
              }
            }}
          >
            <Trash2 />
            {module === "notes" ? "Delete note" : "Remove"}
          </button>
        </>
      )}
    </Sheet>
  );
}
export function Thumb({
  item,
  module,
  fallback,
}: {
  item: Item;
  module: Module;
  fallback: ReactNode;
}) {
  const { ref, src } = useVisibleImage(
    true,
    useCallback(
      () => request<string>({ op: "preview", module, id: item.id, large: false }),
      [module, item.id],
    ),
  );
  return (
    <span ref={ref}>
      {src ? <img draggable={false} className="photo" src={src} alt="" /> : fallback}
    </span>
  );
}
export function Clear({
  module,
  all = false,
  done,
}: {
  module: "shelf" | "clipboard";
  all?: boolean;
  done?: () => void;
}) {
  const [open, set] = useState(false);
  const label = all ? "Clear all history" : "Clear unpinned";
  return (
    <>
      <Tool icon={Trash2} label={label} click={() => set(true)}>
        {all && label}
      </Tool>
      {open && (
        <Sheet title={label} close={() => set(false)}>
          <p>
            {module === "shelf"
              ? "Remove all unpinned entries and managed copies? Originals stay in place."
              : all
                ? "Permanently delete all history, including pinned items?"
                : "Delete all unpinned history?"}
          </p>
          <button
            type="button"
            onClick={() => {
              set(false);
              request({ op: "remove", module, all })
                .then(() => {
                  refresh();
                  done?.();
                  notify("Cleared");
                })
                .catch(failure);
            }}
          >
            Confirm clear
          </button>
        </Sheet>
      )}
    </>
  );
}
