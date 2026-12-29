"use client";

import { useSyncExternalStore } from "react";
import { THEME_COLOR } from "@/lib/theme-color";

const QUERY = "(prefers-color-scheme: dark)";

const isNight = () => {
  const mode = document.documentElement.dataset.mode;
  return mode ? mode === "dark" : matchMedia(QUERY).matches;
};

const subscribe = (onChange: () => void) => {
  const mq = matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  window.addEventListener("modechange", onChange);
  return () => {
    mq.removeEventListener("change", onChange);
    window.removeEventListener("modechange", onChange);
  };
};

export function ThemeToggle() {
  const night = useSyncExternalStore(subscribe, isNight, () => null);

  const toggle = () => {
    const next = isNight() ? "light" : "dark";
    const apply = () => {
      document.documentElement.dataset.mode = next;
      document.querySelectorAll('meta[name="theme-color"]').forEach((tag) => tag.setAttribute("content", THEME_COLOR[next]));
      try {
        localStorage.setItem("mode", next);
      } catch {}
      window.dispatchEvent(new Event("modechange"));
    };
    if (document.startViewTransition) document.startViewTransition(apply);
    else apply();
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={night ?? undefined}
      aria-label="Night mode"
      className="corner mode-pill"
      onClick={toggle}
    >
      <span className="mode-pill__thumb" aria-hidden="true" />
      <span className="mode-pill__label mode-pill__label--day" aria-hidden="true">
        Day
      </span>
      <span className="mode-pill__label mode-pill__label--night" aria-hidden="true">
        Night
      </span>
    </button>
  );
}
