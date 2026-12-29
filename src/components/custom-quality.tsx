"use client";

import { placePopup } from "@/lib/popup-position";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

const COMMIT_MS = 150;

type Props = {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  value: number;
  size?: string | null;
  disabled?: boolean;
  onChange: (value: number) => void;
  onClose: () => void;
};

export function CustomQuality({ anchor, open, value, size, disabled, onChange, onClose }: Props) {
  const [draft, setDraft] = useState(value);
  const [committed, setCommitted] = useState(value);
  if (value !== committed) {
    setCommitted(value);
    setDraft(value);
  }
  const commitTimer = useRef(0);
  const commit = (next: number) => {
    window.clearTimeout(commitTimer.current);
    if (next !== value) onChange(next);
  };
  const live = draft === value ? size : size === undefined ? undefined : null;
  const [last, setLast] = useState<string | null>(null);
  if (typeof live === "string" && live !== last) setLast(live);
  const shown = typeof live === "string" ? live : last;
  const popupRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const popup = popupRef.current;
    const trigger = anchor.current;
    if (!popup) return;
    if (!open || !trigger) {
      if (popup.matches(":popover-open")) popup.hidePopover();
      return;
    }
    if (!popup.matches(":popover-open")) popup.showPopover();
    const { left, top, width, height } = trigger.getBoundingClientRect();
    const place = placePopup(
      { left, top, width, height },
      { width: popup.offsetWidth, height: popup.offsetHeight },
      { width: window.innerWidth },
    );
    popup.dataset.side = place.side;
    popup.style.left = `${place.left}px`;
    popup.style.top = `${place.top}px`;
    popup.style.setProperty("--arrow-x", `${place.arrowX}px`);
  }, [open, anchor, draft, shown]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!popupRef.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onClose();
      anchor.current?.focus();
    };
    const scroll = (e: Event) => {
      if (!popupRef.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    document.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", key);
      document.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open, anchor, onClose]);

  useEffect(() => () => window.clearTimeout(commitTimer.current), []);

  useEffect(() => {
    const popup = popupRef.current;
    return () => {
      if (popup?.matches(":popover-open")) popup.hidePopover();
    };
  }, []);

  return (
    <div ref={popupRef} className="quality-popup keep-motion" role="dialog" aria-label="Custom quality" popover="manual">
      <div className="quality-popup__row">
        <input
          ref={inputRef}
          type="range"
          aria-label="Custom quality"
          min={1}
          max={100}
          step={1}
          value={draft}
          disabled={disabled}
          onChange={(e) => {
            const next = Number(e.target.value);
            setDraft(next);
            window.clearTimeout(commitTimer.current);
            commitTimer.current = window.setTimeout(() => onChange(next), COMMIT_MS);
          }}
          onPointerUp={() => commit(draft)}
          onKeyUp={() => commit(draft)}
          onBlur={() => commit(draft)}
        />
        <output>
          {draft}%
          {live !== undefined && (
            <span className="quality-popup__size" data-pending={live === null || undefined}>
              {" "}({shown ?? "…"})
            </span>
          )}
        </output>
      </div>
      <span className="quality-popup__arrow" aria-hidden="true" />
    </div>
  );
}
