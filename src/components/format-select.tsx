"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";

type Props = {
  value: string; options: string[]; onChange: (v: string) => void; label: string; disabled?: boolean; display?: (option: string) => string;
  valueLabel?: string;
  onPick?: (option: string) => void;
  triggerRef?: RefObject<HTMLButtonElement | null>;
};

const GAP = 8;
const EDGE = 8;
const PAGE = 5;
const TYPE_MS = 500;

export function FormatSelect({ value, options, onChange, label, disabled, display = (option) => option, valueLabel, onPick, triggerRef: externalRef }: Props) {
  const labels = options.map(display).join("\n");
  const listId = useId();
  const ownRef = useRef<HTMLButtonElement>(null);
  const triggerRef = externalRef ?? ownRef;
  const listRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", timer: 0 });
  const [openState, setOpen] = useState(false);
  const open = openState && !disabled;
  const [active, setActive] = useState(0);

  const selected = Math.max(0, options.indexOf(value));
  const optionId = (i: number) => `${listId}-o${i}`;

  const openMenu = (index = selected) => {
    if (disabled) return;
    setActive(index);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const choose = (i: number) => {
    const next = options[i];
    if (next === undefined) return;
    if (next !== value) onChange(next);
    onPick?.(next);
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    const trigger = triggerRef.current;
    if (!list || !trigger) return;
    if (!open) {
      if (list.matches(":popover-open")) list.hidePopover();
      return;
    }
    list.style.maxHeight = "";
    if (!list.matches(":popover-open")) list.showPopover();
    const t = trigger.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    list.style.width = "max-content";
    const width = Math.min(Math.max(t.width, 9 * rem, list.offsetWidth), window.innerWidth - 2 * EDGE);
    const natural = Math.min(list.scrollHeight, 18 * rem);
    const vh = window.innerHeight;
    const below = vh - t.bottom - GAP - EDGE;
    const above = t.top - GAP - EDGE;
    const placeBelow = natural <= below || (natural > above && below >= above);
    const room = placeBelow ? below : above;
    const height = Math.min(natural, Math.max(room, 0));
    list.style.maxHeight = `${height}px`;
    list.style.width = `${width}px`;
    list.style.left = `${Math.max(EDGE, Math.min(t.left, window.innerWidth - EDGE - width))}px`;
    list.dataset.side = placeBelow ? "bottom" : "top";
    list.style.top = `${placeBelow ? t.bottom + GAP : t.top - GAP - height}px`;
  }, [open, labels, triggerRef]);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const el = list?.children[active] as HTMLElement | undefined;
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!listRef.current?.contains(target) && !triggerRef.current?.contains(target)) close();
    };
    const scroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open, triggerRef]);

  useEffect(() => {
    const state = typed.current;
    const list = listRef.current;
    return () => {
      window.clearTimeout(state.timer);
      if (list?.matches(":popover-open")) list.hidePopover();
    };
  }, []);

  const typeahead = (char: string) => {
    const state = typed.current;
    window.clearTimeout(state.timer);
    state.text += char.toLowerCase();
    state.timer = window.setTimeout(() => (state.text = ""), TYPE_MS);
    const hit = options.findIndex((o) => display(o).toLowerCase().startsWith(state.text));
    if (hit < 0) return;
    if (open) setActive(hit);
    else choose(hit);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const last = options.length - 1;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openMenu();
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        typeahead(e.key);
      }
      return;
    }
    const move = (to: number) => {
      e.preventDefault();
      setActive(Math.max(0, Math.min(last, to)));
    };
    switch (e.key) {
      case "ArrowDown":
        return move(active + 1);
      case "ArrowUp":
        return move(active - 1);
      case "Home":
        return move(0);
      case "End":
        return move(last);
      case "PageDown":
        return move(active + PAGE);
      case "PageUp":
        return move(active - PAGE);
      case "Enter":
      case " ":
        e.preventDefault();
        choose(active);
        return close();
      case "Escape":
        e.preventDefault();
        return close();
      case "Tab":
        choose(active);
        return close();
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          typeahead(e.key);
        }
    }
  };

  return (
    <span className="select">
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className="select__trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-label={label}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
        onBlur={close}
      >
        <span>{valueLabel ?? display(value)}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" />
        </svg>
      </button>
      <ul
        ref={listRef}
        id={listId}
        className="select__list keep-motion"
        role="listbox"
        aria-label={label}
        popover="manual"
        onMouseDown={(e) => e.preventDefault()}
      >
        {options.map((option, i) => (
          <li
            key={option}
            id={optionId(i)}
            role="option"
            aria-selected={option === value}
            className={i === active ? "select__option is-active" : "select__option"}
            onMouseEnter={() => setActive(i)}
            onClick={() => {
              choose(i);
              close();
            }}
          >
            {display(option)}
            {option === value && (
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M2.5 7.5l3 3 6-7" />
              </svg>
            )}
          </li>
        ))}
      </ul>
    </span>
  );
}
